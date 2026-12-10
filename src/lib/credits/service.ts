import type { PostgrestError } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";
import { isMissingTableError } from "@/lib/supabase/schema-compat";

/**
 * Chave mestra do modo de testes:
 * - Quando unset ou "false": créditos ilimitados (sem bloqueio nem desconto na carteira).
 * - Quando "true": aplica a franquia em 2 baldes (cycle + topup) e cobra cada ação de IA.
 */
export function isCreditsEnforcementEnabled(): boolean {
  return process.env.CREDITS_ENFORCEMENT_ENABLED?.trim().toLowerCase() === "true";
}

export class InsufficientCreditsError extends Error {
  readonly statusCode = 402;
  readonly code = "INSUFFICIENT_CREDITS";

  constructor(
    message = "Seus créditos disponíveis acabaram para esta ação."
  ) {
    super(message);
    this.name = "InsufficientCreditsError";
  }
}

export interface WalletLedgerItem {
  id: string;
  bucket: "cycle" | "topup" | "mixed";
  deltaTenths: number;
  actionType: string;
  createdAt: string;
}

export interface TeacherWalletSummary {
  enforcementEnabled: boolean;
  unlimitedTestMode: boolean;
  migrationPending: boolean;
  walletId: string | null;
  cycleCreditsTenths: number;
  topupCreditsTenths: number;
  totalCreditsTenths: number;
  cycleRenewsAt: string | null;
  topupExpiresAt: string | null;
  recentEntries: WalletLedgerItem[];
}

function isMissingCreditsInfraError(
  error: Pick<PostgrestError, "code" | "message"> | null | undefined
): boolean {
  if (!error) return false;
  if (isMissingTableError(error)) return true;
  const msg = (error.message || "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    msg.includes("could not find the function") ||
    (msg.includes("function") && msg.includes("does not exist"))
  );
}

function computeActiveBalances(raw: {
  cycle_credits_tenths?: number | null;
  cycle_renews_at?: string | null;
  topup_credits_tenths?: number | null;
  topup_expires_at?: string | null;
}) {
  const now = Date.now();
  const cycleExpired =
    Boolean(raw.cycle_renews_at) &&
    new Date(raw.cycle_renews_at as string).getTime() < now;
  const topupExpired =
    Boolean(raw.topup_expires_at) &&
    new Date(raw.topup_expires_at as string).getTime() < now;

  const cycleCreditsTenths = cycleExpired
    ? 0
    : Math.max(0, Number(raw.cycle_credits_tenths || 0));
  const topupCreditsTenths = topupExpired
    ? 0
    : Math.max(0, Number(raw.topup_credits_tenths || 0));

  return {
    cycleCreditsTenths,
    topupCreditsTenths,
    totalCreditsTenths: cycleCreditsTenths + topupCreditsTenths,
  };
}

export async function getTeacherWalletSummary(
  teacherId: string,
  emailConfirmed = false
): Promise<TeacherWalletSummary> {
  const enforcementEnabled = isCreditsEnforcementEnabled();
  const baseEmpty: TeacherWalletSummary = {
    enforcementEnabled,
    unlimitedTestMode: !enforcementEnabled,
    migrationPending: false,
    walletId: null,
    cycleCreditsTenths: 0,
    topupCreditsTenths: 0,
    totalCreditsTenths: 0,
    cycleRenewsAt: null,
    topupExpiresAt: null,
    recentEntries: [],
  };

  if (!hasSupabaseAdminEnv()) {
    return { ...baseEmpty, migrationPending: true };
  }

  const admin = createAdminClient();
  const { data: ensured, error: ensureErr } = await admin.rpc(
    "ensure_teacher_wallet",
    {
      p_teacher_id: teacherId,
      p_grant_welcome: emailConfirmed,
    }
  );

  if (ensureErr) {
    if (isMissingCreditsInfraError(ensureErr)) {
      return { ...baseEmpty, migrationPending: true };
    }
    throw new Error(ensureErr.message);
  }

  const walletData = (ensured || {}) as {
    wallet_id?: string;
    cycle_credits_tenths?: number | null;
    cycle_renews_at?: string | null;
    topup_credits_tenths?: number | null;
    topup_expires_at?: string | null;
  };

  const balances = computeActiveBalances(walletData);
  const walletId = walletData.wallet_id || null;

  let recentEntries: WalletLedgerItem[] = [];
  if (walletId) {
    const { data: ledgerRows } = await admin
      .from("credit_ledger")
      .select("id, bucket, delta_tenths, action_type, created_at")
      .eq("wallet_id", walletId)
      .order("created_at", { ascending: false })
      .limit(20);

    recentEntries = (ledgerRows || []).map((row) => ({
      id: row.id as string,
      bucket: row.bucket as "cycle" | "topup" | "mixed",
      deltaTenths: Number(row.delta_tenths || 0),
      actionType: row.action_type as string,
      createdAt: row.created_at as string,
    }));
  }

  return {
    enforcementEnabled,
    unlimitedTestMode: !enforcementEnabled,
    migrationPending: false,
    walletId,
    ...balances,
    cycleRenewsAt: walletData.cycle_renews_at || null,
    topupExpiresAt: walletData.topup_expires_at || null,
    recentEntries,
  };
}

export interface ReserveAndRunParams<T> {
  teacherId?: string | null;
  emailConfirmed?: boolean;
  actionType: string;
  costTenths: number;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
  run: () => Promise<T>;
}

/**
 * Executa uma ação de IA protegida por reserva + estorno automático nos 2 baldes.
 * Em modo de testes (`CREDITS_ENFORCEMENT_ENABLED !== "true"`), libera ilimitado
 * sem gerar saldo negativo na carteira do usuário.
 */
export async function withCreditReservation<T>(
  params: ReserveAndRunParams<T>
): Promise<T> {
  if (
    !isCreditsEnforcementEnabled() ||
    !hasSupabaseAdminEnv() ||
    !params.teacherId ||
    params.costTenths <= 0
  ) {
    return params.run();
  }

  const admin = createAdminClient();
  const { data: ensured, error: ensureErr } = await admin.rpc(
    "ensure_teacher_wallet",
    {
      p_teacher_id: params.teacherId,
      p_grant_welcome: Boolean(params.emailConfirmed),
    }
  );

  if (ensureErr) {
    if (isMissingCreditsInfraError(ensureErr)) {
      // Não derruba a aplicação caso a migration 0005 ainda não tenha sido aplicada
      return params.run();
    }
    throw new Error(ensureErr.message);
  }

  const walletId = (ensured as { wallet_id?: string } | null)?.wallet_id;
  if (!walletId) {
    throw new Error("Não foi possível localizar a carteira do professor.");
  }

  const key =
    params.idempotencyKey ||
    `${params.actionType}:${params.teacherId}:${crypto.randomUUID()}`;

  const { data: consumeRaw, error: consumeErr } = await admin.rpc(
    "consume_credits",
    {
      p_wallet_id: walletId,
      p_actor_id: params.teacherId,
      p_amount_tenths: params.costTenths,
      p_action_type: params.actionType,
      p_idempotency_key: key,
      p_metadata: params.metadata || {},
    }
  );

  if (consumeErr) {
    if (isMissingCreditsInfraError(consumeErr)) {
      return params.run();
    }
    throw new Error(consumeErr.message);
  }

  const consumeRes = (consumeRaw || {}) as {
    ok?: boolean;
    error_code?: string;
  };

  if (!consumeRes.ok) {
    if (consumeRes.error_code === "INSUFFICIENT_CREDITS") {
      throw new InsufficientCreditsError();
    }
    throw new Error("Não foi possível validar seus créditos agora.");
  }

  try {
    return await params.run();
  } catch (error) {
    try {
      await admin.rpc("refund_credits", {
        p_wallet_id: walletId,
        p_actor_id: params.teacherId,
        p_original_idempotency_key: key,
        p_reason:
          error instanceof Error ? error.message.slice(0, 140) : "ai_failure",
      });
    } catch {
      // Estorno melhor esforço para não mascarar o erro original
    }
    throw error;
  }
}
