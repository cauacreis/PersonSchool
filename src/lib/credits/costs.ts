/**
 * Valores internos em décimos de crédito (10 = 1,0 crédito) para evitar erro
 * de ponto flutuante e suportar ações fracionárias (ex.: 0,5 crédito).
 */
export const WELCOME_CREDITS_TENTHS = 120; // 12 créditos iniciais

export const CREDIT_COSTS_TENTHS = {
  regenerate_question: 5, // 0,5 crédito
  extract_topics: 10, // 1,0 crédito
  grade_open_ended_batch: 10, // 1,0 crédito por lote de até 10 dissertativas
  quick_lesson: 20, // 2,0 créditos
  lesson_package: 20, // 2,0 créditos
  diagnostic_or_assessment: 30, // 3,0 créditos
  roadmap: 40, // 4,0 créditos
} as const;

export type CreditActionKey = keyof typeof CREDIT_COSTS_TENTHS;

export function calculateOpenEndedGradingCostTenths(
  openEndedCount: number
): number {
  const safeCount = Number.isFinite(openEndedCount)
    ? Math.max(0, Math.floor(openEndedCount))
    : 0;
  if (safeCount === 0) return 0;
  return Math.ceil(safeCount / 10) * CREDIT_COSTS_TENTHS.grade_open_ended_batch;
}

export function formatCredits(tenths: number): string {
  const safeTenths = Number.isFinite(tenths) ? Math.max(0, Math.round(tenths)) : 0;
  const whole = safeTenths / 10;
  if (Number.isInteger(whole)) {
    return String(whole);
  }
  return whole.toFixed(1).replace(".", ",");
}
