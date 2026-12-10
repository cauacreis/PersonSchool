import { NextResponse } from "next/server";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { getTeacherWalletSummary } from "@/lib/credits/service";

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  try {
    const summary = await getTeacherWalletSummary(
      auth.user.id,
      Boolean(auth.user.email_confirmed_at)
    );
    return NextResponse.json(summary);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível carregar o saldo.";
    return jsonError(message, 500);
  }
}
