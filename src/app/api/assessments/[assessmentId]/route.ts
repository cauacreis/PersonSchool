import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { isMissingColumnError, omitKeys } from "@/lib/supabase/schema-compat";

const UpdateAssessmentSchema = z.object({
  title: z.string().trim().min(2).max(220).optional(),
  instructions: z.string().trim().max(4000).optional(),
  isPublished: z.boolean().optional(),
  allowStudentFeedback: z.boolean().optional(),
  allowRetakes: z.boolean().optional(),
  maxAttempts: z.number().int().min(1).max(5).optional(),
  twoStageDiagnostic: z.boolean().optional(),
  antiCheatEnabled: z.boolean().optional(),
  status: z.enum(["draft", "open", "closed"]).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ assessmentId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { assessmentId } = await context.params;
  const { data: assessment, error } = await auth.supabase
    .from("assessments")
    .select("*")
    .eq("id", assessmentId)
    .single();

  if (error || !assessment) {
    return jsonError("Avaliação não encontrada.", 404);
  }

  const { data: questions } = await auth.supabase
    .from("assessment_questions")
    .select("*")
    .eq("assessment_id", assessmentId)
    .order("order_index", { ascending: true });

  return NextResponse.json({ assessment, questions: questions || [] });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ assessmentId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { assessmentId } = await context.params;

  try {
    const body = await request.json();
    const parsed = UpdateAssessmentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Dados inválidos para atualizar avaliação.", 400);
    }

    const patch: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) patch.title = parsed.data.title;
    if (parsed.data.instructions !== undefined)
      patch.instructions = parsed.data.instructions;
    if (parsed.data.allowStudentFeedback !== undefined)
      patch.allow_student_feedback = parsed.data.allowStudentFeedback;
    if (parsed.data.allowRetakes !== undefined)
      patch.allow_retakes = parsed.data.allowRetakes;
    if (parsed.data.maxAttempts !== undefined)
      patch.max_attempts = parsed.data.maxAttempts;
    if (parsed.data.twoStageDiagnostic !== undefined)
      patch.two_stage_diagnostic = parsed.data.twoStageDiagnostic;
    if (parsed.data.antiCheatEnabled !== undefined)
      patch.anti_cheat_enabled = parsed.data.antiCheatEnabled;
    if (parsed.data.isPublished !== undefined)
      patch.is_published = parsed.data.isPublished;
    if (parsed.data.status !== undefined) patch.status = parsed.data.status;

    // Keep publication and open status coherent
    if (parsed.data.status === "open") {
      patch.is_published = true;
    } else if (parsed.data.isPublished === true && !parsed.data.status) {
      patch.status = "open";
    } else if (parsed.data.isPublished === false && !parsed.data.status) {
      patch.status = "closed";
    }

    let { data: updated, error } = await auth.supabase
      .from("assessments")
      .update(patch)
      .eq("id", assessmentId)
      .select("*")
      .single();

    if (error && isMissingColumnError(error)) {
      const compatPatch = omitKeys(patch, [
        "allow_retakes",
        "max_attempts",
        "two_stage_diagnostic",
        "anti_cheat_enabled",
      ]);
      const retry = await auth.supabase
        .from("assessments")
        .update(compatPatch)
        .eq("id", assessmentId)
        .select("*")
        .single();
      updated = retry.data;
      error = retry.error;
    }

    if (error || !updated) {
      return jsonError("Não foi possível atualizar a avaliação.", 404);
    }

    if (
      updated.assessment_type === "diagnostic" &&
      updated.status === "open" &&
      updated.is_published
    ) {
      await auth.supabase
        .from("classes")
        .update({ status: "diagnostic_open" })
        .eq("id", updated.class_id)
        .eq("status", "draft");
    }

    return NextResponse.json({ assessment: updated });
  } catch {
    return jsonError("Erro ao atualizar avaliação.", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ assessmentId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { assessmentId } = await context.params;
  const { error } = await auth.supabase
    .from("assessments")
    .delete()
    .eq("id", assessmentId);

  if (error) {
    return jsonError("Não foi possível excluir a avaliação.", 500);
  }

  return NextResponse.json({ deleted: true });
}
