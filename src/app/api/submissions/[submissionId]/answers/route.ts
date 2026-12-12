import { NextResponse } from "next/server";
import { z } from "zod";
import { classifyMasteryBand } from "@/lib/analytics/mastery";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { refreshSubmissionSummary } from "@/lib/assessments/recalculate";

const UpsertAnswerOverrideSchema = z.object({
  questionId: z.string().uuid(),
  teacherOverrideScore: z.number().min(0).max(100).nullable(),
  teacherOverrideNote: z.string().trim().max(2000).nullable().optional(),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ submissionId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { submissionId } = await context.params;

  try {
    const body = await request.json();
    const parsed = UpsertAnswerOverrideSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Dados inválidos para correção manual.", 400);
    }

    const { data: submission } = await auth.supabase
      .from("submissions")
      .select("id, assessment_id")
      .eq("id", submissionId)
      .single();

    if (!submission) {
      return jsonError("Submissão não encontrada.", 404);
    }

    const { data: question } = await auth.supabase
      .from("assessment_questions")
      .select("id")
      .eq("id", parsed.data.questionId)
      .eq("assessment_id", submission.assessment_id)
      .maybeSingle();

    if (!question) {
      return jsonError("Questão não pertence a esta avaliação.", 404);
    }

    const { data: existingAnswer } = await auth.supabase
      .from("submission_answers")
      .select("id, score_pct")
      .eq("submission_id", submissionId)
      .eq("question_id", parsed.data.questionId)
      .maybeSingle();

    const overrideScore =
      parsed.data.teacherOverrideScore !== null
        ? Math.round(parsed.data.teacherOverrideScore * 100) / 100
        : null;

    const effectiveForBand = overrideScore ?? existingAnswer?.score_pct ?? null;

    const { data: savedAnswer, error: upsertErr } = await auth.supabase
      .from("submission_answers")
      .upsert(
        {
          submission_id: submissionId,
          question_id: parsed.data.questionId,
          teacher_override_score: overrideScore,
          teacher_override_note: parsed.data.teacherOverrideNote ?? null,
          mastery_band:
            effectiveForBand !== null
              ? classifyMasteryBand(Number(effectiveForBand))
              : null,
        },
        { onConflict: "submission_id,question_id" }
      )
      .select("*")
      .single();

    if (upsertErr || !savedAnswer) {
      return jsonError("Não foi possível salvar a nota manual.", 500);
    }

    const summary = await refreshSubmissionSummary({
      supabase: auth.supabase,
      submissionId,
    });

    return NextResponse.json({
      answer: savedAnswer,
      totalScorePct: summary?.totalScorePct ?? null,
      status: summary?.status ?? "graded",
    });
  } catch {
    return jsonError("Erro ao salvar correção manual.", 500);
  }
}
