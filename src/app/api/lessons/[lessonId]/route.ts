import { NextResponse } from "next/server";
import { z } from "zod";
import { DetailedLessonPlanSchema } from "@/lib/ai/schemas";
import { jsonError, requireTeacherApi } from "@/lib/api/http";

const UpdateLessonSchema = z.object({
  title: z.string().trim().min(2).max(220).optional(),
  lessonType: z.enum(["leveling", "core", "review", "assessment"]).optional(),
  emphasis: z.enum(["high", "normal", "condensed"]).optional(),
  durationMin: z.number().int().min(15).max(240).optional(),
  diagnosticRationale: z.string().trim().max(2000).optional(),
  status: z.enum(["planned", "detailed", "taught"]).optional(),
  teacherNotes: z.string().trim().max(10000).optional(),
  planContent: DetailedLessonPlanSchema.nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ lessonId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { lessonId } = await context.params;

  try {
    const body = await request.json();
    const parsed = UpdateLessonSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Dados da aula inválidos.", 400);
    }

    const patch: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) patch.title = parsed.data.title;
    if (parsed.data.lessonType !== undefined)
      patch.lesson_type = parsed.data.lessonType;
    if (parsed.data.emphasis !== undefined) patch.emphasis = parsed.data.emphasis;
    if (parsed.data.durationMin !== undefined)
      patch.duration_min = parsed.data.durationMin;
    if (parsed.data.diagnosticRationale !== undefined)
      patch.diagnostic_rationale = parsed.data.diagnosticRationale;
    if (parsed.data.status !== undefined) patch.status = parsed.data.status;
    if (parsed.data.teacherNotes !== undefined)
      patch.teacher_notes = parsed.data.teacherNotes;
    if (parsed.data.planContent !== undefined)
      patch.plan_content = parsed.data.planContent;

    const { data, error } = await auth.supabase
      .from("lessons")
      .update(patch)
      .eq("id", lessonId)
      .select("*")
      .single();

    if (error || !data) {
      return jsonError("Aula não encontrada.", 404);
    }

    return NextResponse.json({ lesson: data });
  } catch {
    return jsonError("Erro ao atualizar a aula.", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ lessonId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { lessonId } = await context.params;
  const { error } = await auth.supabase
    .from("lessons")
    .delete()
    .eq("id", lessonId);

  if (error) {
    return jsonError("Não foi possível excluir a aula.", 500);
  }

  return NextResponse.json({ deleted: true });
}
