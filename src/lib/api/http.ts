import { NextResponse } from "next/server";
import { InsufficientCreditsError } from "@/lib/credits/service";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function aiRouteErrorResponse(
  error: unknown,
  fallbackMessage: string
) {
  if (error instanceof InsufficientCreditsError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: 402 }
    );
  }
  const message = error instanceof Error ? error.message : fallbackMessage;
  return jsonError(message, 500);
}

export async function requireTeacherApi() {
  const auth = await getAuthenticatedTeacher();
  if (auth.missingEnv || !auth.supabase) {
    return {
      ok: false as const,
      response: jsonError(
        "Configuração do Supabase ausente no servidor. Verifique .env.local.",
        503
      ),
    };
  }
  if (!auth.user) {
    return {
      ok: false as const,
      response: jsonError("Sessão expirada ou não autenticada.", 401),
    };
  }
  return {
    ok: true as const,
    supabase: auth.supabase,
    user: auth.user,
  };
}
