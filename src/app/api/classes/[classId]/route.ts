import { NextResponse } from "next/server";
import { z } from "zod";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { isMissingColumnError, omitKeys } from "@/lib/supabase/schema-compat";

const UpdateClassSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  subject: z.string().trim().min(2).max(120).optional(),
  educationLevel: z.string().trim().max(120).nullable().optional(),
  bnccEnabled: z.boolean().optional(),
  syllabusRaw: z.string().max(60000).optional(),
  totalLessons: z.number().int().min(1).max(120).optional(),
  lessonDurationMin: z.number().int().min(15).max(240).optional(),
  lessonsPerWeek: z.number().int().min(1).max(20).optional(),
  consecutiveLessons: z.number().int().min(1).max(6).optional(),
  status: z
    .enum(["draft", "diagnostic_open", "roadmap_ready", "active", "archived"])
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;
  const workspace = await loadClassWorkspaceData(auth.supabase, classId);

  if (!workspace) {
    return jsonError("Turma não encontrada.", 404);
  }

  return NextResponse.json(workspace);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;

  try {
    const body = await request.json();
    const parsed = UpdateClassSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Dados inválidos para atualizar a turma.", 400);
    }

    const patch: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) patch.title = parsed.data.title;
    if (parsed.data.subject !== undefined) patch.subject = parsed.data.subject;
    if (parsed.data.educationLevel !== undefined)
      patch.education_level = parsed.data.educationLevel;
    if (parsed.data.bnccEnabled !== undefined)
      patch.bncc_enabled = parsed.data.bnccEnabled;
    if (parsed.data.syllabusRaw !== undefined)
      patch.syllabus_raw = sanitizePlainText(parsed.data.syllabusRaw, 60000);
    if (parsed.data.totalLessons !== undefined)
      patch.total_lessons = parsed.data.totalLessons;
    if (parsed.data.lessonDurationMin !== undefined)
      patch.lesson_duration_min = parsed.data.lessonDurationMin;
    if (parsed.data.lessonsPerWeek !== undefined)
      patch.lessons_per_week = parsed.data.lessonsPerWeek;
    if (parsed.data.consecutiveLessons !== undefined)
      patch.consecutive_lessons = parsed.data.consecutiveLessons;
    if (parsed.data.status !== undefined) patch.status = parsed.data.status;

    let { data, error } = await auth.supabase
      .from("classes")
      .update(patch)
      .eq("id", classId)
      .select("*")
      .single();

    if (error && isMissingColumnError(error)) {
      const compatPatch = omitKeys(patch, [
        "lessons_per_week",
        "consecutive_lessons",
      ]);
      const retry = await auth.supabase
        .from("classes")
        .update(compatPatch)
        .eq("id", classId)
        .select("*")
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      return jsonError("Não foi possível atualizar a turma.", 404);
    }

    return NextResponse.json({ classRecord: data });
  } catch {
    return jsonError("Erro ao processar atualização da turma.", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;
  const { error } = await auth.supabase
    .from("classes")
    .delete()
    .eq("id", classId);

  if (error) {
    return jsonError("Não foi possível excluir a turma.", 500);
  }

  return NextResponse.json({ deleted: true });
}
