import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/api/http";
import { gradeSubmissionWithAI } from "@/lib/assessments/grading";
import { getClientIp, isRateLimited } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { verifyTokenHash } from "@/lib/security/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";
import type {
  AssessmentQuestionRecord,
  SubmissionAnswerRecord,
} from "@/types/domain";

export const maxDuration = 60;

const FinalSubmitSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        selectedOptionIndex: z.number().int().min(0).max(5).nullable().optional(),
        writtenAnswer: z.string().max(15000).nullable().optional(),
      })
    )
    .optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ submissionId: string }> }
) {
  const ip = getClientIp(request);
  if (isRateLimited(`pub-submit:${ip}`, 20, 60_000)) {
    return jsonError("Muitos envios seguidos. Aguarde um instante.", 429);
  }

  if (!hasSupabaseAdminEnv()) {
    return jsonError("Serviço indisponível.", 503);
  }

  const sessionToken = request.headers.get("x-session-token");
  if (!sessionToken) {
    return jsonError("Token de sessão ausente.", 401);
  }

  const { submissionId } = await context.params;

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = FinalSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Formato de envio inválido.", 400);
    }

    const admin = createAdminClient();
    const { data: submission } = await admin
      .from("submissions")
      .select("id, assessment_id, session_token_hash, status")
      .eq("id", submissionId)
      .maybeSingle();

    if (!submission) {
      return jsonError("Submissão não encontrada.", 404);
    }

    if (!verifyTokenHash(sessionToken, submission.session_token_hash)) {
      return jsonError("Sessão inválida para finalizar envio.", 403);
    }

    const { data: assessment } = await admin
      .from("assessments")
      .select("id, class_id, is_published, status, allow_student_feedback")
      .eq("id", submission.assessment_id)
      .single();

    if (!assessment) {
      return jsonError("Avaliação não encontrada.", 404);
    }

    if (submission.status !== "in_progress") {
      return NextResponse.json({
        alreadySubmitted: true,
        status: submission.status,
      });
    }

    if (!assessment.is_published || assessment.status !== "open") {
      return jsonError("Esta avaliação foi encerrada pelo professor.", 403);
    }

    const [{ data: classRow }, { data: questionsData }] = await Promise.all([
      admin
        .from("classes")
        .select("subject")
        .eq("id", assessment.class_id)
        .single(),
      admin
        .from("assessment_questions")
        .select("*")
        .eq("assessment_id", assessment.id)
        .order("order_index", { ascending: true }),
    ]);

    const questions = (questionsData || []) as AssessmentQuestionRecord[];
    const questionById = new Map(questions.map((q) => [q.id, q]));

    // Flush any final client answers passed in payload
    if (parsed.data.answers && parsed.data.answers.length > 0) {
      const flushRows = parsed.data.answers
        .filter((a) => questionById.has(a.questionId))
        .map((a) => {
          const q = questionById.get(a.questionId)!;
          return {
            submission_id: submissionId,
            question_id: a.questionId,
            selected_option_index:
              q.question_type === "multiple_choice"
                ? a.selectedOptionIndex ?? null
                : null,
            written_answer:
              q.question_type === "open_ended" && a.writtenAnswer
                ? sanitizePlainText(a.writtenAnswer, 15000)
                : null,
          };
        });

      if (flushRows.length > 0) {
        await admin
          .from("submission_answers")
          .upsert(flushRows, { onConflict: "submission_id,question_id" });
      }
    }

    const submittedAt = new Date().toISOString();
    await admin
      .from("submissions")
      .update({ status: "submitted", submitted_at: submittedAt })
      .eq("id", submissionId);

    const { data: currentAnswers } = await admin
      .from("submission_answers")
      .select("*")
      .eq("submission_id", submissionId);

    const graded = await gradeSubmissionWithAI({
      supabase: admin,
      submissionId,
      subject: classRow?.subject || "Disciplina",
      questions,
      existingAnswers: (currentAnswers || []) as SubmissionAnswerRecord[],
    });

    return NextResponse.json({
      submitted: true,
      submittedAt,
      status: graded.submission.status,
      totalScorePct: assessment.allow_student_feedback
        ? graded.submission.total_score_pct
        : null,
      feedbackItems: assessment.allow_student_feedback
        ? graded.answers.map((a) => ({
            questionId: a.question_id,
            scorePct: a.score_pct,
            feedback: a.ai_feedback,
          }))
        : [],
    });
  } catch {
    return jsonError("Erro ao finalizar envio da avaliação.", 500);
  }
}
