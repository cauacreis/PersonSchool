import { NextResponse } from "next/server";
import { z } from "zod";
import { classifyMasteryBand } from "@/lib/analytics/mastery";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { refreshSubmissionSummary } from "@/lib/assessments/recalculate";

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

    const { data: existingAnswer } = await auth.supabase
      .from("submission_answers")
      .select("id, score_pct")
      .eq("id", answerId)
      .eq("submission_id", submissionId)
      .maybeSingle();

    if (!existingAnswer) {
      return jsonError("Resposta não encontrada.", 404);
    }

    const overrideScore =
      parsed.data.teacherOverrideScore !== null
        ? Math.round(parsed.data.teacherOverrideScore * 100) / 100
        : null;

    const effectiveForBand = overrideScore ?? existingAnswer.score_pct ?? null;

    const { data: updatedAnswer, error: answerError } = await auth.supabase
      .from("submission_answers")
      .update({
        teacher_override_score: overrideScore,
        teacher_override_note: parsed.data.teacherOverrideNote ?? null,
        mastery_band:
          effectiveForBand !== null
            ? classifyMasteryBand(Number(effectiveForBand))
            : null,
      })
      .eq("id", answerId)
      .eq("submission_id", submissionId)
      .select("*")
      .single();

    if (answerError || !updatedAnswer) {
      return jsonError("Resposta não encontrada.", 404);
    }

    const summary = await refreshSubmissionSummary({
      supabase: auth.supabase,
      submissionId,
    });

    return NextResponse.json({
      answer: updatedAnswer,
      totalScorePct: summary?.totalScorePct ?? null,
      status: summary?.status ?? "graded",
    });
  } catch {
    return jsonError("Erro ao salvar revisão do professor.", 500);
  }
}
