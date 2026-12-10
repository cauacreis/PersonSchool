import { NextResponse } from "next/server";
import { z } from "zod";
import { generateTargetedAssessmentAI } from "@/lib/ai/generators";
import { jsonError } from "@/lib/api/http";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import { withCreditReservation } from "@/lib/credits/service";
import { gradeSubmissionWithAI } from "@/lib/assessments/grading";
import { mapGeneratedQuestionsToRows } from "@/lib/assessments/persistence";
import {
  buildStudentFeedbackPayload,
  isSubmissionFinalizedForStudent,
  toPublicQuestions,
} from "@/lib/assessments/public-helpers";
import { computeMasteryReport } from "@/lib/analytics/mastery";
import { getClientIp, isRateLimited } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { verifyTokenHash } from "@/lib/security/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv, hasAiProviderEnv } from "@/lib/supabase/env";
import { isMissingColumnError } from "@/lib/supabase/schema-compat";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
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
  tabSwitchCount: z.number().int().min(0).max(500).optional(),
  pasteAttemptCount: z.number().int().min(0).max(500).optional(),
  finalizeNow: z.boolean().optional(),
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
      return jsonError("Sessão inválida para finalizar envio.", 403);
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

    const [{ data: classRow }, { data: questionsData }, { data: topicsData }, { data: studentRow }] =
      await Promise.all([
        admin
          .from("classes")
          .select("subject, education_level, teacher_id")
          .eq("id", assessment.class_id)
          .single(),
        admin
          .from("assessment_questions")
          .select("*")
          .eq("assessment_id", assessment.id)
          .order("order_index", { ascending: true }),
        admin
          .from("topics")
          .select("*")
          .eq("class_id", assessment.class_id)
          .order("order_index", { ascending: true }),
        admin
          .from("students")
          .select("display_name")
          .eq("id", submission.student_id)
          .single(),
      ]);

    const allQuestions = (questionsData || []) as AssessmentQuestionRecord[];
    const topics = (topicsData || []) as TopicRecord[];
    const topicMap = new Map(topics.map((t) => [t.id, t.title]));
    const submissionQuestions = allQuestions.filter(
      (q) =>
        (!q.target_submission_id && (q.stage ?? 1) === 1) ||
        q.target_submission_id === submissionId
    );
    const questionById = new Map(submissionQuestions.map((q) => [q.id, q]));

    if (submission.status !== "in_progress") {
      const { data: existingAns } = await admin
        .from("submission_answers")
        .select("*")
        .eq("submission_id", submissionId);
      const feedbackPayload = buildStudentFeedbackPayload({
        assessment,
        submission,
        questions: submissionQuestions,
        answers: (existingAns || []) as SubmissionAnswerRecord[],
        topics,
      });
      return NextResponse.json({
        alreadySubmitted: true,
        status: submission.status,
        ...feedbackPayload,
      });
    }

    if (!assessment.is_published || assessment.status !== "open") {
      return jsonError("Esta avaliação foi encerrada pelo professor.", 403);
    }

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

    if (
      parsed.data.tabSwitchCount !== undefined ||
      parsed.data.pasteAttemptCount !== undefined
    ) {
      const telemetryPatch: Record<string, number> = {};
      if (parsed.data.tabSwitchCount !== undefined) {
        telemetryPatch.tab_switch_count = parsed.data.tabSwitchCount;
      }
      if (parsed.data.pasteAttemptCount !== undefined) {
        telemetryPatch.paste_attempt_count = parsed.data.pasteAttemptCount;
      }
      await admin
        .from("submissions")
        .update(telemetryPatch)
        .eq("id", submissionId);
    }

    const { data: currentAnswers } = await admin
      .from("submission_answers")
      .select("*")
      .eq("submission_id", submissionId);

    const existingAnswers = (currentAnswers || []) as SubmissionAnswerRecord[];

    // Check 2-stage diagnostic transition (Stage 1 -> Personalized Stage 2)
    const isStage1OfTwoStage =
      Boolean(assessment.two_stage_diagnostic) &&
      (submission.current_stage ?? 1) === 1 &&
      !submissionQuestions.some((q) => q.target_submission_id === submissionId);

    if (isStage1OfTwoStage && hasAiProviderEnv() && topics.length > 0) {
      const stage1Questions = submissionQuestions.filter(
        (q) => !q.target_submission_id && (q.stage ?? 1) === 1
      );

      const stage1Graded = await gradeSubmissionWithAI({
        supabase: admin,
        submissionId,
        subject: classRow?.subject || "Disciplina",
        questions: stage1Questions,
        existingAnswers,
        topics,
        teacherId: classRow?.teacher_id ?? null,
      });

      // Keep submission in_progress while moving to Stage 2
      await admin
        .from("submissions")
        .update({
          status: "in_progress",
          current_stage: 2,
          stage1_completed_at: new Date().toISOString(),
        })
        .eq("id", submissionId);

      // Compute which topics this student struggled with in Stage 1
      const ansByQ = new Map(
        stage1Graded.answers.map((a) => [a.question_id, a])
      );
      const topicIdxMap = new Map(topics.map((t, idx) => [t.id, idx]));
      const weakTopicIndexes = new Set<number>();
      for (const q of stage1Questions) {
        const a = ansByQ.get(q.id);
        const s = a?.score_pct ?? 0;
        if (s < 75 && q.topic_id && topicIdxMap.has(q.topic_id)) {
          weakTopicIndexes.add(topicIdxMap.get(q.topic_id)!);
        }
      }
      const focusIndexes =
        weakTopicIndexes.size > 0
          ? [...weakTopicIndexes]
          : topics.slice(0, 3).map((_, i) => i);

      try {
        const stage1Mastery = computeMasteryReport({
          topics,
          questions: stage1Questions,
          students: [
            {
              id: submission.student_id,
              class_id: assessment.class_id,
              display_name: studentRow?.display_name || "Estudante",
              external_identifier: null,
              created_at: new Date().toISOString(),
            },
          ],
          submissions: [{ ...submission, status: "graded" }],
          answers: stage1Graded.answers,
        });

        const stage2Gen = await withCreditReservation({
          teacherId: classRow?.teacher_id ?? null,
          emailConfirmed: false,
          actionType: "diagnostic_stage2",
          costTenths: CREDIT_COSTS_TENTHS.diagnostic_or_assessment,
          metadata: { assessmentId: assessment.id, submissionId, stage: 2 },
          run: () =>
            generateTargetedAssessmentAI({
              subject: classRow?.subject || "Disciplina",
              educationLevel: classRow?.education_level || null,
              assessmentType: "diagnostic",
              titleHint: `${assessment.title} — Etapa 2 personalizada`,
              questionCount: Math.min(4, Math.max(3, focusIndexes.length + 1)),
              topics,
              focusTopicIndexes: focusIndexes,
              mastery: stage1Mastery,
              avoidPrompts: stage1Questions.map((q) => q.prompt),
              studentFocusNote: `Etapa 2 individualizada para ${
                studentRow?.display_name || "o estudante"
              } (desempenho na Etapa 1: ${Math.round(
                stage1Graded.submission.total_score_pct ?? 0
              )}%). Crie questões inéditas com novos valores e situações diferentes da Etapa 1 para evitar cola entre colegas.`,
              teacherId: classRow?.teacher_id ?? null,
            }),
        });

        const stage2Rows = mapGeneratedQuestionsToRows(
          assessment.id,
          stage2Gen.questions,
          topics,
          {
            stage: 2,
            targetSubmissionId: submissionId,
            startOrderIndex: stage1Questions.length,
          }
        );

        const { data: insertedStage2, error: stage2Err } = await admin
          .from("assessment_questions")
          .insert(stage2Rows)
          .select("*");

        if (!stage2Err && insertedStage2 && insertedStage2.length > 0) {
          return NextResponse.json({
            submitted: false,
            stage: 2,
            stage1ScorePct: stage1Graded.submission.total_score_pct,
            stage2Questions: toPublicQuestions(
              insertedStage2 as AssessmentQuestionRecord[],
              topicMap
            ),
          });
        }

        if (stage2Err && isMissingColumnError(stage2Err)) {
          // DB hasn't run 0002 yet — fall through gracefully to single-stage finalize
        }
      } catch (stage2GenError) {
        console.warn(
          "[PersonSchool] Falha ao gerar Etapa 2 personalizada; finalizando Etapa 1:",
          stage2GenError
        );
      }
    }

    const submittedAt = new Date().toISOString();
    await admin
      .from("submissions")
      .update({ status: "submitted", submitted_at: submittedAt })
      .eq("id", submissionId);

    const finalizeSubmission =
      Boolean(parsed.data.finalizeNow) ||
      isSubmissionFinalizedForStudent(assessment, submission);

    const graded = await gradeSubmissionWithAI({
      supabase: admin,
      submissionId,
      subject: classRow?.subject || "Disciplina",
      questions: submissionQuestions,
      existingAnswers,
      topics,
      finalizeSubmission,
      teacherId: classRow?.teacher_id ?? null,
    });

    const feedbackPayload = buildStudentFeedbackPayload({
      assessment,
      submission: graded.submission as SubmissionRecord,
      questions: submissionQuestions,
      answers: graded.answers,
      topics,
    });

    return NextResponse.json({
      submitted: true,
      submittedAt,
      status: graded.submission.status,
      ...feedbackPayload,
    });
  } catch {
    return jsonError("Erro ao finalizar envio da avaliação.", 500);
  }
}
