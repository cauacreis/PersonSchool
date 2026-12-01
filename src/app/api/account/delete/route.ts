import { NextResponse } from "next/server";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";

export async function DELETE() {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  try {
    await auth.supabase.from("classes").delete().eq("teacher_id", auth.user.id);
    await auth.supabase.from("profiles").delete().eq("id", auth.user.id);

    if (hasSupabaseAdminEnv()) {
      const admin = createAdminClient();
      await admin.auth.admin.deleteUser(auth.user.id);
    }

    await auth.supabase.auth.signOut();
    return NextResponse.json({ deleted: true });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível excluir a conta.";
    return jsonError(message, 500);
  }
}
