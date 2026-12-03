import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { isMissingTableError } from "@/lib/supabase/schema-compat";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ quickLessonId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { quickLessonId } = await context.params;
  if (!z.string().uuid().safeParse(quickLessonId).success) {
    return jsonError("Identificador inválido.", 400);
  }

  const { error } = await auth.supabase
    .from("quick_lessons")
    .delete()
    .eq("id", quickLessonId)
    .eq("teacher_id", auth.user.id);

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ deleted: true });
    }
    return jsonError("Não foi possível excluir a aula salva.", 500);
  }

  return NextResponse.json({ deleted: true });
}
