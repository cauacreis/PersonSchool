-- PersonSchool: Carteira de Créditos em 2 Baldes (Ciclo + Top-up) e Ledger Imutável
-- Execute este arquivo no SQL Editor do projeto Supabase após 0004_usage_logs_and_time_baseline.sql.

-- 1. Carteira de créditos (suporta professor individual B2C e escola B2B)
create table if not exists public.credit_wallets (
  id uuid primary key default gen_random_uuid(),
  owner_type text not null check (owner_type in ('teacher', 'organization')),
  owner_id uuid not null,
  cycle_credits_tenths integer not null default 0 check (cycle_credits_tenths >= 0),
  cycle_renews_at timestamptz,
  topup_credits_tenths integer not null default 0 check (topup_credits_tenths >= 0),
  topup_expires_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  unique (owner_type, owner_id)
);

create index if not exists idx_credit_wallets_owner
  on public.credit_wallets(owner_type, owner_id);

drop trigger if exists trg_credit_wallets_updated_at on public.credit_wallets;
create trigger trg_credit_wallets_updated_at
  before update on public.credit_wallets
  for each row execute function public.set_updated_at();

-- 2. Extrato imutável (auditoria e idempotência)
create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.credit_wallets(id) on delete cascade,
  actor_teacher_id uuid references public.profiles(id) on delete set null,
  bucket text not null check (bucket in ('cycle', 'topup', 'mixed')),
  delta_tenths integer not null,
  action_type text not null,
  idempotency_key text unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_credit_ledger_wallet_created
  on public.credit_ledger(wallet_id, created_at desc);

-- 3. Row Level Security (leitura pelo dono; mutações apenas via service_role/RPC)
alter table public.credit_wallets enable row level security;
alter table public.credit_ledger enable row level security;

drop policy if exists "credit_wallets_select_own" on public.credit_wallets;
create policy "credit_wallets_select_own" on public.credit_wallets
  for select using (owner_type = 'teacher' and owner_id = auth.uid());

drop policy if exists "credit_ledger_select_own" on public.credit_ledger;
create policy "credit_ledger_select_own" on public.credit_ledger
  for select using (
    exists (
      select 1
      from public.credit_wallets w
      where w.id = wallet_id
        and w.owner_type = 'teacher'
        and w.owner_id = auth.uid()
    )
  );

-- 4. RPC atômica: cria carteira do professor e concede bônus inicial (12 créditos = 120 décimos) após e-mail confirmado
create or replace function public.ensure_teacher_wallet(
  p_teacher_id uuid,
  p_grant_welcome boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.credit_wallets%rowtype;
  v_welcome_key text := 'welcome:' || p_teacher_id::text;
begin
  insert into public.credit_wallets (owner_type, owner_id)
  values ('teacher', p_teacher_id)
  on conflict (owner_type, owner_id) do nothing;

  select *
  into v_wallet
  from public.credit_wallets
  where owner_type = 'teacher' and owner_id = p_teacher_id
  for update;

  if p_grant_welcome and not exists (
    select 1 from public.credit_ledger where idempotency_key = v_welcome_key
  ) then
    update public.credit_wallets
    set
      cycle_credits_tenths = cycle_credits_tenths + 120,
      cycle_renews_at = coalesce(cycle_renews_at, now() + interval '60 days')
    where id = v_wallet.id
    returning * into v_wallet;

    insert into public.credit_ledger (
      wallet_id,
      actor_teacher_id,
      bucket,
      delta_tenths,
      action_type,
      idempotency_key,
      metadata
    ) values (
      v_wallet.id,
      p_teacher_id,
      'cycle',
      120,
      'welcome_bonus',
      v_welcome_key,
      jsonb_build_object('note', 'Saldo inicial de boas-vindas (12 créditos)')
    );
  end if;

  return jsonb_build_object(
    'wallet_id', v_wallet.id,
    'cycle_credits_tenths', v_wallet.cycle_credits_tenths,
    'cycle_renews_at', v_wallet.cycle_renews_at,
    'topup_credits_tenths', v_wallet.topup_credits_tenths,
    'topup_expires_at', v_wallet.topup_expires_at
  );
end;
$$;

-- 5. RPC atômica: consome primeiro cycle_credits_tenths e só depois topup_credits_tenths
create or replace function public.consume_credits(
  p_wallet_id uuid,
  p_actor_id uuid,
  p_amount_tenths integer,
  p_action_type text,
  p_idempotency_key text,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.credit_wallets%rowtype;
  v_existing public.credit_ledger%rowtype;
  v_eff_cycle integer;
  v_eff_topup integer;
  v_from_cycle integer;
  v_from_topup integer;
  v_bucket text;
begin
  if p_amount_tenths is null or p_amount_tenths <= 0 then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_AMOUNT');
  end if;

  if p_idempotency_key is not null then
    select * into v_existing
    from public.credit_ledger
    where idempotency_key = p_idempotency_key;

    if found then
      select * into v_wallet from public.credit_wallets where id = p_wallet_id;
      return jsonb_build_object(
        'ok', true,
        'idempotent', true,
        'cycle_remaining', coalesce(v_wallet.cycle_credits_tenths, 0),
        'topup_remaining', coalesce(v_wallet.topup_credits_tenths, 0)
      );
    end if;
  end if;

  select * into v_wallet
  from public.credit_wallets
  where id = p_wallet_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'WALLET_NOT_FOUND');
  end if;

  v_eff_cycle := case
    when v_wallet.cycle_renews_at is not null and v_wallet.cycle_renews_at < now() then 0
    else v_wallet.cycle_credits_tenths
  end;

  v_eff_topup := case
    when v_wallet.topup_expires_at is not null and v_wallet.topup_expires_at < now() then 0
    else v_wallet.topup_credits_tenths
  end;

  if (v_eff_cycle + v_eff_topup) < p_amount_tenths then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'INSUFFICIENT_CREDITS',
      'cycle_remaining', v_eff_cycle,
      'topup_remaining', v_eff_topup
    );
  end if;

  v_from_cycle := least(v_eff_cycle, p_amount_tenths);
  v_from_topup := p_amount_tenths - v_from_cycle;

  v_bucket := case
    when v_from_cycle > 0 and v_from_topup > 0 then 'mixed'
    when v_from_topup > 0 then 'topup'
    else 'cycle'
  end;

  update public.credit_wallets
  set
    cycle_credits_tenths = v_eff_cycle - v_from_cycle,
    topup_credits_tenths = v_eff_topup - v_from_topup
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.credit_ledger (
    wallet_id,
    actor_teacher_id,
    bucket,
    delta_tenths,
    action_type,
    idempotency_key,
    metadata
  ) values (
    v_wallet.id,
    p_actor_id,
    v_bucket,
    -p_amount_tenths,
    p_action_type,
    p_idempotency_key,
    coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object(
      'from_cycle', v_from_cycle,
      'from_topup', v_from_topup
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'bucket', v_bucket,
    'from_cycle', v_from_cycle,
    'from_topup', v_from_topup,
    'cycle_remaining', v_wallet.cycle_credits_tenths,
    'topup_remaining', v_wallet.topup_credits_tenths
  );
end;
$$;

-- 6. RPC atômica: estorna créditos aos baldes originais em falha de IA
create or replace function public.refund_credits(
  p_wallet_id uuid,
  p_actor_id uuid,
  p_original_idempotency_key text,
  p_reason text default 'ai_failure'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_original public.credit_ledger%rowtype;
  v_wallet public.credit_wallets%rowtype;
  v_refund_key text := 'refund:' || p_original_idempotency_key;
  v_from_cycle integer := 0;
  v_from_topup integer := 0;
  v_total integer := 0;
  v_bucket text;
begin
  if exists (select 1 from public.credit_ledger where idempotency_key = v_refund_key) then
    return jsonb_build_object('ok', true, 'idempotent', true);
  end if;

  select * into v_original
  from public.credit_ledger
  where idempotency_key = p_original_idempotency_key
    and wallet_id = p_wallet_id;

  if not found or v_original.delta_tenths >= 0 then
    return jsonb_build_object('ok', false, 'error_code', 'ORIGINAL_DEBIT_NOT_FOUND');
  end if;

  v_total := abs(v_original.delta_tenths);
  v_from_cycle := coalesce((v_original.metadata->>'from_cycle')::integer, case when v_original.bucket = 'cycle' then v_total else 0 end);
  v_from_topup := coalesce((v_original.metadata->>'from_topup')::integer, case when v_original.bucket = 'topup' then v_total else 0 end);

  if (v_from_cycle + v_from_topup) <> v_total then
    v_from_cycle := v_total;
    v_from_topup := 0;
  end if;

  v_bucket := case
    when v_from_cycle > 0 and v_from_topup > 0 then 'mixed'
    when v_from_topup > 0 then 'topup'
    else 'cycle'
  end;

  select * into v_wallet
  from public.credit_wallets
  where id = p_wallet_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'WALLET_NOT_FOUND');
  end if;

  update public.credit_wallets
  set
    cycle_credits_tenths = cycle_credits_tenths + v_from_cycle,
    topup_credits_tenths = topup_credits_tenths + v_from_topup
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.credit_ledger (
    wallet_id,
    actor_teacher_id,
    bucket,
    delta_tenths,
    action_type,
    idempotency_key,
    metadata
  ) values (
    v_wallet.id,
    p_actor_id,
    v_bucket,
    v_total,
    'refund',
    v_refund_key,
    jsonb_build_object(
      'reason', p_reason,
      'original_key', p_original_idempotency_key,
      'from_cycle', v_from_cycle,
      'from_topup', v_from_topup
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'cycle_remaining', v_wallet.cycle_credits_tenths,
    'topup_remaining', v_wallet.topup_credits_tenths
  );
end;
$$;

-- 7. RPC atômica: concede franquia de ciclo (renova balde 1) ou recarga extra (soma no balde 2)
create or replace function public.grant_credits(
  p_wallet_id uuid,
  p_bucket text,
  p_amount_tenths integer,
  p_action_type text,
  p_idempotency_key text,
  p_expires_at timestamptz default null,
  p_actor_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.credit_wallets%rowtype;
  v_active_topup integer;
begin
  if p_amount_tenths is null or p_amount_tenths <= 0 then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_AMOUNT');
  end if;
  if p_bucket not in ('cycle', 'topup') then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_BUCKET');
  end if;

  if p_idempotency_key is not null and exists (
    select 1 from public.credit_ledger where idempotency_key = p_idempotency_key
  ) then
    select * into v_wallet from public.credit_wallets where id = p_wallet_id;
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'cycle_remaining', coalesce(v_wallet.cycle_credits_tenths, 0),
      'topup_remaining', coalesce(v_wallet.topup_credits_tenths, 0)
    );
  end if;

  select * into v_wallet
  from public.credit_wallets
  where id = p_wallet_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'WALLET_NOT_FOUND');
  end if;

  if p_bucket = 'cycle' then
    update public.credit_wallets
    set
      cycle_credits_tenths = p_amount_tenths,
      cycle_renews_at = coalesce(p_expires_at, now() + interval '1 month')
    where id = v_wallet.id
    returning * into v_wallet;
  else
    v_active_topup := case
      when v_wallet.topup_expires_at is not null and v_wallet.topup_expires_at < now() then 0
      else v_wallet.topup_credits_tenths
    end;

    update public.credit_wallets
    set
      topup_credits_tenths = v_active_topup + p_amount_tenths,
      topup_expires_at = greatest(
        coalesce(topup_expires_at, now()),
        coalesce(p_expires_at, now() + interval '365 days')
      )
    where id = v_wallet.id
    returning * into v_wallet;
  end if;

  insert into public.credit_ledger (
    wallet_id,
    actor_teacher_id,
    bucket,
    delta_tenths,
    action_type,
    idempotency_key,
    metadata
  ) values (
    v_wallet.id,
    p_actor_id,
    p_bucket,
    p_amount_tenths,
    p_action_type,
    p_idempotency_key,
    coalesce(p_metadata, '{}'::jsonb)
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'cycle_remaining', v_wallet.cycle_credits_tenths,
    'topup_remaining', v_wallet.topup_credits_tenths
  );
end;
$$;
