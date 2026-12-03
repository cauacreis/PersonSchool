import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/api/http";
import {
  buildStudentFeedbackPayload,
  normalizePersonName,
  toPublicQuestions,
} from "@/lib/assessments/public-helpers";
import { getClientIp, isRateLimited } from "@/lib/security/rate-limit";
import {
  generateSessionToken,
  hashToken,
  verifyTokenHash,
} from "@/lib/security/tokens";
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

const StartSubmissionSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  externalIdentifier: z.string().trim().max(80).optional().nullable(),
  resumeSubmissionId: z.string().uuid().optional(),
  sessionToken: z.string().min(16).max(200).optional(),
  resumeByIp: z.boolean().optional(),
  startNewAttempt: z.boolean().optional(),
});

async function loadSubmissionContext(
  admin: ReturnType<typeof createAdminClient>,
  assessment: AssessmentRecord,
  submission: SubmissionRecord,
  sessionToken: string,
  resumedByIp = false
) {
  const [{ data: student }, { data: answersData }, { data: qData }, { data: topicsData }] =
    await Promise.all([
      admin
        .from("students")
        .select("display_name, external_identifier")
        .eq("id", submission.student_id)
        .single(),
      admin
        .from("submission_answers")
        .select("*")
        .eq("submission_id", submission.id),
      admin
        .from("assessment_questions")
        .select("*")
        .eq("assessment_id", assessment.id)
        .order("order_index", { ascending: true }),
      admin
        .from("topics")
        .select("*")
        .eq("class_id", assessment.class_id),
    ]);

  const topics = (topicsData || []) as TopicRecord[];
  const topicMap = new Map(topics.map((t) => [t.id, t.title]));
  const allQuestions = (qData || []) as AssessmentQuestionRecord[];
  const currentStage = submission.current_stage ?? 1;

  const submissionQuestions = allQuestions.filter((q) => {
    if (!q.target_submission_id && (q.stage ?? 1) === 1) return true;
    return q.target_submission_id === submission.id;
  });

  const activeStageQuestions =
    currentStage === 2 && submission.status === "in_progress"
      ? submissionQuestions.filter((q) => q.target_submission_id === submission.id)
      : submissionQuestions;

  const answers = (answersData || []) as SubmissionAnswerRecord[];

  const feedbackPayload =
    submission.status !== "in_progress"
      ? buildStudentFeedbackPayload({
          assessment,
          submission,
          questions: submissionQuestions,
          answers,
          topics,
        })
      : null;

  return {
    resumed: true,
    resumedByIp,
    submissionId: submission.id,
    sessionToken,
    status: submission.status,
    currentStage,
    attemptNumber: submission.attempt_number ?? 1,
    maxAttempts: assessment.allow_retakes ? assessment.max_attempts ?? 3 : 1,
    submittedAt: submission.submitted_at,
    studentName: student?.display_name || "",
    questions: toPublicQuestions(activeStageQuestions, topicMap),
    answers: answers.map((a) => ({
      questionId: a.question_id,
      selectedOptionIndex: a.selected_option_index,
      writtenAnswer: a.written_answer,
    })),
    ...(feedbackPayload ? feedbackPayload : {}),
  };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ shareCode: string }> }
) {
  const ip = getClientIp(request);
  if (isRateLimited(`pub-start:${ip}`, 30, 60_000)) {
    return jsonError("Muitas tentativas seguidas. Aguarde um minuto.", 429);
  }

  if (!hasSupabaseAdminEnv()) {
    return jsonError("Serviço temporariamente indisponível.", 503);
  }

  const { shareCode } = await context.params;
  const normalizedCode = shareCode.trim().toUpperCase();
  const ipHash = hashToken(ip);

  try {
    const body = await request.json();
    const parsed = StartSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Informe seu nome completo para iniciar.", 400);
    }

    const admin = createAdminClient();
    const { data: assessmentData } = await admin
      .from("assessments")
      .select("*")
      .eq("share_code", normalizedCode)
      .maybeSingle();

    if (!assessmentData) {
      return jsonError("Avaliação não encontrada.", 404);
    }
    const assessment = assessmentData as AssessmentRecord;

    // 1. Token-verified resume (localStorage / client state)
    if (parsed.data.resumeSubmissionId && parsed.data.sessionToken) {
      const { data: existingSub } = await admin
        .from("submissions")
        .select("*")
        .eq("id", parsed.data.resumeSubmissionId)
        .eq("assessment_id", assessment.id)
        .maybeSingle();

      if (
        existingSub &&
        verifyTokenHash(parsed.data.sessionToken, existingSub.session_token_hash)
      ) {
        const payload = await loadSubmissionContext(
          admin,
          assessment,
          existingSub as SubmissionRecord,
          parsed.data.sessionToken,
          false
        );
        return NextResponse.json(payload);
      }
    }

    if (!assessment.is_published || assessment.status !== "open") {
      return jsonError(
        "Esta avaliação está encerrada para novas respostas.",
        403
      );
    }

    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // 2. IP-based recovery when student dropped off the page without localStorage
    if (!parsed.data.startNewAttempt) {
      const normalizedInputName = parsed.data.displayName
        ? normalizePersonName(parsed.data.displayName)
        : null;

      let ipQuery = admin
        .from("submissions")
        .select("*")
        .eq("assessment_id", assessment.id)
        .eq("client_ip_hash", ipHash)
        .eq("status", "in_progress")
        .gte("started_at", cutoffIso)
        .order("started_at", { ascending: false })
        .limit(5);

      if (normalizedInputName) {
        ipQuery = ipQuery.eq("student_name_normalized", normalizedInputName);
      }

      const { data: ipMatches, error: ipErr } = await ipQuery;
      if (!ipErr && ipMatches && ipMatches.length > 0) {
        const shouldAutoResume =
          Boolean(normalizedInputName) ||
          (parsed.data.resumeByIp && ipMatches.length === 1);

        if (shouldAutoResume) {
          const targetSub = ipMatches[0] as SubmissionRecord;
          const freshToken = generateSessionToken();
          await admin
            .from("submissions")
            .update({ session_token_hash: hashToken(freshToken) })
            .eq("id", targetSub.id);

          const payload = await loadSubmissionContext(
            admin,
            assessment,
            targetSub,
            freshToken,
            true
          );
          return NextResponse.json(payload);
        }
      }
    }

    const displayName = parsed.data.displayName?.trim();
    if (!displayName || displayName.length < 2) {
      return jsonError("Informe seu nome para iniciar.", 400);
    }

    const normalizedName = normalizePersonName(displayName);
    const externalId = parsed.data.externalIdentifier?.trim() || null;
    let studentId: string | null = null;

    if (externalId) {
      const { data: matchedStudent } = await admin
        .from("students")
        .select("id")
        .eq("class_id", assessment.class_id)
        .eq("external_identifier", externalId)
        .maybeSingle();
      if (matchedStudent) {
        studentId = matchedStudent.id;
      }
    }

    // Also match existing student by normalized name in this class if retakes are enabled
    if (!studentId && assessment.allow_retakes) {
      const { data: classStudents } = await admin
        .from("students")
        .select("id, display_name")
        .eq("class_id", assessment.class_id);
      const found = (classStudents || []).find(
        (s) => normalizePersonName(s.display_name) === normalizedName
      );
      if (found) {
        studentId = found.id;
      }
    }

    if (!studentId) {
      const { data: createdStudent, error: studentError } = await admin
        .from("students")
        .insert({
          class_id: assessment.class_id,
          display_name: displayName,
          external_identifier: externalId,
        })
        .select("id")
        .single();

      if (studentError || !createdStudent) {
        return jsonError("Não foi possível registrar o aluno.", 500);
      }
      studentId = createdStudent.id;
    }

    // Check attempt limits for retakes
    let attemptNumber = 1;
    const maxAttempts = assessment.allow_retakes
      ? assessment.max_attempts ?? 3
      : 1;

    if (assessment.allow_retakes) {
      const { data: priorSubs } = await admin
        .from("submissions")
        .select("*")
        .eq("assessment_id", assessment.id)
        .eq("student_id", studentId)
        .order("started_at", { ascending: false });

      const priorList = (priorSubs || []) as SubmissionRecord[];
      const inProgress = priorList.find((s) => s.status === "in_progress");
      if (inProgress && !parsed.data.startNewAttempt) {
        const freshToken = generateSessionToken();
        await admin
          .from("submissions")
          .update({ session_token_hash: hashToken(freshToken) })
          .eq("id", inProgress.id);
        const payload = await loadSubmissionContext(
          admin,
          assessment,
          inProgress,
          freshToken,
          true
        );
        return NextResponse.json(payload);
      }

      const completedCount = priorList.filter(
        (s) => s.status !== "in_progress"
      ).length;
      const alreadyFinalized = priorList.some((s) => s.finalized_by_student);
      if (alreadyFinalized || completedCount >= maxAttempts) {
        return jsonError(
          `Você já concluiu o limite de ${maxAttempts} tentativas nesta tarefa.`,
          403
        );
      }
      attemptNumber = completedCount + 1;
    }

    const sessionToken = generateSessionToken();
    const sessionTokenHash = hashToken(sessionToken);

    const baseSub = {
      assessment_id: assessment.id,
      student_id: studentId,
      session_token_hash: sessionTokenHash,
      status: "in_progress",
    };

    let { data: submission, error: subError } = await admin
      .from("submissions")
      .insert({
        ...baseSub,
        client_ip_hash: ipHash,
        student_name_normalized: normalizedName,
        attempt_number: attemptNumber,
        current_stage: 1,
      })
      .select("*")
      .single();

    if (subError && isMissingColumnError(subError)) {
      const retry = await admin
        .from("submissions")
        .insert(baseSub)
        .select("*")
        .single();
      submission = retry.data;
      subError = retry.error;
    }

    if (subError || !submission) {
      return jsonError("Não foi possível iniciar sua avaliação.", 500);
    }

    return NextResponse.json(
      {
        resumed: false,
        submissionId: submission.id,
        sessionToken,
        status: submission.status,
        currentStage: 1,
        attemptNumber,
        maxAttempts,
        studentName: displayName,
        answers: [],
      },
      { status: 201 }
    );
  } catch {
    return jsonError("Erro ao iniciar sessão de resposta.", 500);
  }
}
