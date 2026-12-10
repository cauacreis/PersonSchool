-- PersonSchool: Telemetria real de consumo de IA e linha de base para "Seu tempo recuperado"
-- Execute este arquivo no SQL Editor do projeto Supabase após 0003_quick_lessons_and_header.sql.

-- 1. Linha de base editável do professor para estimar tempo economizado no painel
alter table public.profiles
  add column if not exists time_baseline jsonb not null
  default '{"lessonMin": 45, "assessmentMin": 40, "openEndedPer10Min": 25}'::jsonb;

-- 2. Log invisível de uso e custo de IA por chamada (consumo interno / telemetria)
create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid references public.profiles(id) on delete set null,
  action_type text not null,
  provider text not null,
  model_id text not null,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  estimated_cost_usd numeric(12, 6) not null default 0 check (estimated_cost_usd >= 0),
  latency_ms integer not null default 0 check (latency_ms >= 0),
  success boolean not null default true,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_ai_usage_logs_teacher_created
  on public.ai_usage_logs(teacher_id, created_at desc);

create index if not exists idx_ai_usage_logs_action_created
  on public.ai_usage_logs(action_type, created_at desc);

alter table public.ai_usage_logs enable row level security;

drop policy if exists "ai_usage_logs_select_own" on public.ai_usage_logs;
create policy "ai_usage_logs_select_own" on public.ai_usage_logs
  for select using (auth.uid() = teacher_id);
