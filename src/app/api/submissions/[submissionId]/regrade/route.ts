import { NextResponse } from "next/server";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { gradeSubmissionWithAI } from "@/lib/assessments/grading";
import type {
  AssessmentQuestionRecord,
  SubmissionAnswerRecord,
} from "@/types/domain";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ submissionId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { submissionId } = await context.params;

  try {
    const { data: submission } = await auth.supabase
      .from("submissions")
      .select("id, assessment_id")
      .eq("id", submissionId)
      .single();

    if (!submission) {
      return jsonError("Submissão não encontrada.", 404);
    }

    const { data: assessment } = await auth.supabase
      .from("assessments")
      .select("id, class_id")
      .eq("id", submission.assessment_id)
      .single();

    if (!assessment) {
      return jsonError("Avaliação não encontrada.", 404);
    }

    const [{ data: classRecord }, { data: questions }, { data: existingAnswers }] =
      await Promise.all([
        auth.supabase
          .from("classes")
          .select("subject")
          .eq("id", assessment.class_id)
          .single(),
        auth.supabase
          .from("assessment_questions")
          .select("*")
          .eq("assessment_id", assessment.id)
          .order("order_index", { ascending: true }),
        auth.supabase
          .from("submission_answers")
          .select("*")
          .eq("submission_id", submissionId),
      ]);

    const result = await gradeSubmissionWithAI({
      supabase: auth.supabase,
      submissionId,
      subject: classRecord?.subject || "Disciplina",
      questions: (questions || []) as AssessmentQuestionRecord[],
      existingAnswers: (existingAnswers || []) as SubmissionAnswerRecord[],
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      throwOnCreditError: true,
    });

    return NextResponse.json(result);
  } catch (error) {
    return aiRouteErrorResponse(
      error,
      "Não foi possível reprocessar a correção."
    );
  }
}
