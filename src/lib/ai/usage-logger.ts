import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";

export type AiUsageActionType =
  | "extract_topics"
  | "diagnostic"
  | "roadmap"
  | "lesson_package"
  | "quick_lesson"
  | "targeted_assessment"
  | "refine_roadmap"
  | "refine_lesson"
  | "refine_assessment"
  | "regenerate_question"
  | "grade_open_ended"
  | "audit_questions";

export interface ModelTokenPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

/**
 * Tabela de referência em USD por 1M tokens (referência dez/2026).
 * Usada apenas para telemetria interna de custo/margem.
 */
export const MODEL_PRICING_USD: Record<string, ModelTokenPricing> = {
  "gemini-flash-lite-latest": { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  "gemini-2.5-flash-lite": { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  "gemini-3.5-flash-lite": { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  "gemini-3.1-flash-lite": { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  "gemini-2.5-flash": { inputPerMillionUsd: 0.3, outputPerMillionUsd: 2.5 },
  "gemini-3-flash-preview": { inputPerMillionUsd: 0.5, outputPerMillionUsd: 3.0 },
  "openai/gpt-oss-120b": { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.7 },
  "meta-llama/llama-4-scout-17b-16e-instruct": {
    inputPerMillionUsd: 0.11,
    outputPerMillionUsd: 0.34,
  },
  "llama-3.3-70b-versatile": { inputPerMillionUsd: 0.59, outputPerMillionUsd: 0.79 },
  "openrouter/free": { inputPerMillionUsd: 0, outputPerMillionUsd: 0 },
};

const FALLBACK_PRICING: ModelTokenPricing = {
  inputPerMillionUsd: 0.2,
  outputPerMillionUsd: 0.8,
};

export function getModelPricingUsd(modelId: string): ModelTokenPricing {
  const normalized = modelId.trim().toLowerCase();
  if (normalized in MODEL_PRICING_USD) {
    return MODEL_PRICING_USD[normalized];
  }
  if (normalized.endsWith(":free") || normalized === "openrouter/free") {
    return { inputPerMillionUsd: 0, outputPerMillionUsd: 0 };
  }
  if (normalized.includes("flash-lite")) {
    return { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 };
  }
  if (normalized.includes("flash")) {
    return { inputPerMillionUsd: 0.3, outputPerMillionUsd: 2.5 };
  }
  return FALLBACK_PRICING;
}

export function estimateCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number
): number {
  const safeIn = Number.isFinite(inputTokens) ? Math.max(0, inputTokens) : 0;
  const safeOut = Number.isFinite(outputTokens) ? Math.max(0, outputTokens) : 0;
  const pricing = getModelPricingUsd(modelId);
  const raw =
    (safeIn / 1_000_000) * pricing.inputPerMillionUsd +
    (safeOut / 1_000_000) * pricing.outputPerMillionUsd;
  return Math.round(raw * 1_000_000) / 1_000_000;
}

export interface AiUsageLogInput {
  teacherId?: string | null;
  actionType: AiUsageActionType;
  provider: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  success: boolean;
}

/**
 * Grava telemetria interna de tokens/custo sem jamais bloquear ou quebrar o fluxo principal.
 */
export async function recordAiUsageLog(entry: AiUsageLogInput): Promise<void> {
  if (!hasSupabaseAdminEnv()) return;

  try {
    const admin = createAdminClient();
    const safeIn = Number.isFinite(entry.inputTokens)
      ? Math.max(0, Math.round(entry.inputTokens))
      : 0;
    const safeOut = Number.isFinite(entry.outputTokens)
      ? Math.max(0, Math.round(entry.outputTokens))
      : 0;
    const safeLatency = Number.isFinite(entry.latencyMs)
      ? Math.max(0, Math.round(entry.latencyMs))
      : 0;

    await admin.from("ai_usage_logs").insert({
      teacher_id: entry.teacherId || null,
      action_type: entry.actionType,
      provider: entry.provider,
      model_id: entry.modelId,
      input_tokens: safeIn,
      output_tokens: safeOut,
      estimated_cost_usd: estimateCostUsd(entry.modelId, safeIn, safeOut),
      latency_ms: safeLatency,
      success: entry.success,
    });
  } catch {
    // Telemetria nunca deve interromper geração pedagógica
  }
}
