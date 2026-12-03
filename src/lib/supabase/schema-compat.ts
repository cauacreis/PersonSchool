import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Detecta erros de coluna ainda inexistente no schema cache do Supabase
 * (ex: antes da migration 0002 ser executada no SQL Editor).
 */
export function isMissingColumnError(
  error: Pick<PostgrestError, "code" | "message"> | null | undefined
): boolean {
  if (!error) return false;
  const msg = (error.message || "").toLowerCase();
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    msg.includes("schema cache") ||
    msg.includes("could not find the") ||
    (msg.includes("column") && msg.includes("does not exist"))
  );
}

export function isMissingTableError(
  error: Pick<PostgrestError, "code" | "message"> | null | undefined
): boolean {
  if (!error) return false;
  const msg = (error.message || "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("could not find the table") ||
    (msg.includes("relation") && msg.includes("does not exist"))
  );
}

export function omitKeys<T extends Record<string, unknown>>(
  obj: T,
  keys: readonly string[]
): Record<string, unknown> {
  const keySet = new Set(keys);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!keySet.has(k)) {
      out[k] = v;
    }
  }
  return out;
}
