import { NextResponse } from "next/server";
import { z } from "zod";
import {
  classifyMasteryBand,
  computeSubmissionScorePct,
} from "@/lib/analytics/mastery";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import type {
  AssessmentQuestionRecord,
  SubmissionAnswerRecord,
} from "@/types/domain";

const OverrideAnswerSchema = z.object({
  teacherOverrideScore: z.number().min(0).max(100).nullable(),
  teacherOverrideNote: z.string().trim().max(2000).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ submissionId: string; answerId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { submissionId, answerId } = await context.params;

  try {
    const body = await request.json();
    const parsed = OverrideAnswerSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Nota ou observação inválida.", 400);
    }

    const { data: submission } = await auth.supabase
      .from("submissions")
      .select("id, assessment_id")
      .eq("id", submissionId)
      .single();

    if (!submission) {
      return jsonError("Submissão não encontrada.", 404);
    }

    const overrideScore =
      parsed.data.teacherOverrideScore !== null
        ? Math.round(parsed.data.teacherOverrideScore * 100) / 100
        : null;

    const patch: Record<string, unknown> = {
      teacher_override_score: overrideScore,
      teacher_override_note: parsed.data.teacherOverrideNote ?? null,
    };

    if (overrideScore !== null) {
      patch.mastery_band = classifyMasteryBand(overrideScore);
    }

    const { data: updatedAnswer, error: answerError } = await auth.supabase
      .from("submission_answers")
      .update(patch)
      .eq("id", answerId)
      .eq("submission_id", submissionId)
      .select("*")
      .single();

    if (answerError || !updatedAnswer) {
      return jsonError("Resposta não encontrada.", 404);
    }

    const [{ data: questions }, { data: answers }] = await Promise.all([
      auth.supabase
        .from("assessment_questions")
        .select("id, points")
        .eq("assessment_id", submission.assessment_id),
      auth.supabase
        .from("submission_answers")
        .select("question_id, score_pct, teacher_override_score")
        .eq("submission_id", submissionId),
    ]);

    const newTotal = computeSubmissionScorePct(
      (questions || []) as Pick<AssessmentQuestionRecord, "id" | "points">[],
      (answers || []) as Pick<
        SubmissionAnswerRecord,
        "question_id" | "score_pct" | "teacher_override_score"
      >[]
    );

    await auth.supabase
      .from("submissions")
      .update({
        total_score_pct: newTotal,
        status: "graded",
        graded_at: new Date().toISOString(),
      })
      .eq("id", submissionId);

    return NextResponse.json({
      answer: updatedAnswer,
      totalScorePct: newTotal,
    });
  } catch {
    return jsonError("Erro ao salvar revisão do professor.", 500);
  }
}
