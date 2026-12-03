import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { buildStudentFeedbackPayload } from "@/lib/assessments/public-helpers";
import { verifyTokenHash } from "@/lib/security/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";
import { isMissingColumnError } from "@/lib/supabase/schema-compat";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

export async function POST(
  request: Request,
  context: { params: Promise<{ submissionId: string }> }
) {
  if (!hasSupabaseAdminEnv()) {
    return jsonError("Serviço indisponível.", 503);
  }

  const sessionToken = request.headers.get("x-session-token");
  if (!sessionToken) {
    return jsonError("Token de sessão ausente.", 401);
  }

  const { submissionId } = await context.params;
  const admin = createAdminClient();

  const { data: submissionData } = await admin
    .from("submissions")
    .select("*")
    .eq("id", submissionId)
    .maybeSingle();

  if (!submissionData) {
    return jsonError("Submissão não encontrada.", 404);
  }
  const submission = submissionData as SubmissionRecord;

  if (!verifyTokenHash(sessionToken, submission.session_token_hash)) {
    return jsonError("Sessão inválida.", 403);
  }

  const { data: assessmentData } = await admin
    .from("assessments")
    .select("*")
    .eq("id", submission.assessment_id)
    .single();

  if (!assessmentData) {
    return jsonError("Avaliação não encontrada.", 404);
  }
  const assessment = assessmentData as AssessmentRecord;

  const { data: updated, error: updateErr } = await admin
    .from("submissions")
    .update({ finalized_by_student: true })
    .eq("id", submissionId)
    .select("*")
    .single();

  if (updateErr && !isMissingColumnError(updateErr)) {
    return jsonError("Não foi possível encerrar a tarefa.", 500);
  }

  const finalSub: SubmissionRecord = (updated as SubmissionRecord) || {
    ...submission,
    finalized_by_student: true,
  };

  const [{ data: questionsData }, { data: answersData }, { data: topicsData }] =
    await Promise.all([
      admin
        .from("assessment_questions")
        .select("*")
        .eq("assessment_id", assessment.id)
        .order("order_index", { ascending: true }),
      admin
        .from("submission_answers")
        .select("*")
        .eq("submission_id", submissionId),
      admin
        .from("topics")
        .select("*")
        .eq("class_id", assessment.class_id),
    ]);

  const submissionQuestions = (
    (questionsData || []) as AssessmentQuestionRecord[]
  ).filter(
    (q) =>
      (!q.target_submission_id && (q.stage ?? 1) === 1) ||
      q.target_submission_id === submissionId
  );

  const feedbackPayload = buildStudentFeedbackPayload({
    assessment,
    submission: finalSub,
    questions: submissionQuestions,
    answers: (answersData || []) as SubmissionAnswerRecord[],
    topics: (topicsData || []) as TopicRecord[],
  });

  return NextResponse.json({
    ...feedbackPayload,
    finalized: true,
  });
}
