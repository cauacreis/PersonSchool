import type { SupabaseClient } from "@supabase/supabase-js";
import {
  classifyMasteryBand,
  computeSubmissionScorePct,
} from "@/lib/analytics/mastery";
import {
  buildMultipleChoiceGradingUpdate,
  buildStudentImprovementSummary,
} from "@/lib/assessments/grading";
import { isMissingColumnError, omitKeys } from "@/lib/supabase/schema-compat";
import type {
  AssessmentQuestionRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

export interface RecalculationSummary {
  totalSubmissions: number;
  recalculatedSubmissions: number;
  updatedAnswers: number;
  preservedManualOverrides: number;
}

export function buildSubmissionRecalculationPlan(params: {
  allQuestions: AssessmentQuestionRecord[];
  submissions: SubmissionRecord[];
  answers: SubmissionAnswerRecord[];
  topics: TopicRecord[];
}) {
  const answersBySubmission = new Map<string, SubmissionAnswerRecord[]>();
  for (const ans of params.answers) {
    const list = answersBySubmission.get(ans.submission_id) ?? [];
    list.push(ans);
    answersBySubmission.set(ans.submission_id, list);
  }

  const questionById = new Map(params.allQuestions.map((q) => [q.id, q]));
  const answerUpserts: ReturnType<typeof buildMultipleChoiceGradingUpdate>[] =
    [];
  let preservedManualOverrides = 0;

  for (const sub of params.submissions) {
    const subAnswers = answersBySubmission.get(sub.id) ?? [];
    for (const ans of subAnswers) {
      const q = questionById.get(ans.question_id);
      if (!q) continue;
      if (q.question_type !== "multiple_choice" || q.manual_grading) continue;

      if (
        typeof ans.teacher_override_score === "number" &&
        !Number.isNaN(ans.teacher_override_score)
      ) {
        preservedManualOverrides += 1;
      }

      const nextUpdate = buildMultipleChoiceGradingUpdate({
        submissionId: sub.id,
        question: q,
        existing: ans,
      });

      const changed =
        ans.score_pct !== nextUpdate.score_pct ||
        ans.mastery_band !== nextUpdate.mastery_band ||
        ans.ai_feedback !== nextUpdate.ai_feedback;

      if (changed) {
        answerUpserts.push(nextUpdate);
        ans.score_pct = nextUpdate.score_pct;
        ans.mastery_band = nextUpdate.mastery_band;
        ans.ai_feedback = nextUpdate.ai_feedback;
        ans.detected_misconceptions = nextUpdate.detected_misconceptions;
        ans.improvement_points = nextUpdate.improvement_points;
      }
    }
  }

  const submissionPatches: {
    id: string;
    total_score_pct: number | null;
    status: "submitted" | "graded";
    graded_at: string | null;
    improvement_summary: string;
  }[] = [];

  for (const sub of params.submissions) {
    const subQuestions = params.allQuestions.filter(
      (q) =>
        (!q.target_submission_id && (q.stage ?? 1) === 1) ||
        q.target_submission_id === sub.id
    );
    const subAnswers = answersBySubmission.get(sub.id) ?? [];
    const ansByQ = new Map(subAnswers.map((a) => [a.question_id, a]));

    const hasPendingManualAnswer = subQuestions.some((q) => {
      const ans = ansByQ.get(q.id);
      if (!ans) return false;
      return (
        ans.score_pct === null &&
        (ans.teacher_override_score === null ||
          ans.teacher_override_score === undefined)
      );
    });

    const totalScorePct = computeSubmissionScorePct(subQuestions, subAnswers);
    const status: "submitted" | "graded" =
      !hasPendingManualAnswer && totalScorePct !== null
        ? "graded"
        : "submitted";
    const improvementSummary = buildStudentImprovementSummary({
      questions: subQuestions,
      answers: subAnswers,
      topics: params.topics,
    });

    const prevScore =
      sub.total_score_pct !== null ? Number(sub.total_score_pct) : null;

    if (
      prevScore !== totalScorePct ||
      sub.status !== status ||
      (sub.improvement_summary ?? null) !== improvementSummary
    ) {
      submissionPatches.push({
        id: sub.id,
        total_score_pct: totalScorePct,
        status,
        graded_at:
          status === "graded"
            ? sub.graded_at || new Date().toISOString()
            : null,
        improvement_summary: improvementSummary,
      });
    }
  }

  return {
    answerUpserts,
    submissionPatches,
    preservedManualOverrides,
  };
}

export async function recalculateAssessmentSubmissions(params: {
  supabase: SupabaseClient;
  assessmentId: string;
}): Promise<RecalculationSummary> {
  const { data: submissionsData } = await params.supabase
    .from("submissions")
    .select("*")
    .eq("assessment_id", params.assessmentId)
    .in("status", ["submitted", "graded"]);

  const submissions = (submissionsData || []) as SubmissionRecord[];
  if (submissions.length === 0) {
    return {
      totalSubmissions: 0,
      recalculatedSubmissions: 0,
      updatedAnswers: 0,
      preservedManualOverrides: 0,
    };
  }

  const { data: assessment } = await params.supabase
    .from("assessments")
    .select("class_id")
    .eq("id", params.assessmentId)
    .single();

  const subIds = submissions.map((s) => s.id);
  const [{ data: questionsData }, { data: answersData }, { data: topicsData }] =
    await Promise.all([
      params.supabase
        .from("assessment_questions")
        .select("*")
        .eq("assessment_id", params.assessmentId)
        .order("order_index", { ascending: true }),
      params.supabase
        .from("submission_answers")
        .select("*")
        .in("submission_id", subIds),
      assessment?.class_id
        ? params.supabase
            .from("topics")
            .select("*")
            .eq("class_id", assessment.class_id)
        : Promise.resolve({ data: [] }),
    ]);

  const plan = buildSubmissionRecalculationPlan({
    allQuestions: (questionsData || []) as AssessmentQuestionRecord[],
    submissions,
    answers: (answersData || []) as SubmissionAnswerRecord[],
    topics: (topicsData || []) as TopicRecord[],
  });

  if (plan.answerUpserts.length > 0) {
    const { error: upsertErr } = await params.supabase
      .from("submission_answers")
      .upsert(plan.answerUpserts, { onConflict: "submission_id,question_id" });

    if (upsertErr && isMissingColumnError(upsertErr)) {
      const compat = plan.answerUpserts.map((u) =>
        omitKeys(u as unknown as Record<string, unknown>, ["improvement_points"])
      );
      await params.supabase
        .from("submission_answers")
        .upsert(compat, { onConflict: "submission_id,question_id" });
    }
  }

  for (const patch of plan.submissionPatches) {
    const updateBody = {
      total_score_pct: patch.total_score_pct,
      status: patch.status,
      graded_at: patch.graded_at,
      improvement_summary: patch.improvement_summary,
    };
    const { error } = await params.supabase
      .from("submissions")
      .update(updateBody)
      .eq("id", patch.id);

    if (error && isMissingColumnError(error)) {
      await params.supabase
        .from("submissions")
        .update({
          total_score_pct: patch.total_score_pct,
          status: patch.status,
          graded_at: patch.graded_at,
        })
        .eq("id", patch.id);
    }
  }

  return {
    totalSubmissions: submissions.length,
    recalculatedSubmissions: plan.submissionPatches.length,
    updatedAnswers: plan.answerUpserts.length,
    preservedManualOverrides: plan.preservedManualOverrides,
  };
}

export async function refreshSubmissionSummary(params: {
  supabase: SupabaseClient;
  submissionId: string;
}) {
  const { data: submission } = await params.supabase
    .from("submissions")
    .select("*")
    .eq("id", params.submissionId)
    .single();

  if (!submission) return null;

  const { data: assessment } = await params.supabase
    .from("assessments")
    .select("class_id")
    .eq("id", submission.assessment_id)
    .single();

  const [{ data: qData }, { data: ansData }, { data: topicsData }] =
    await Promise.all([
      params.supabase
        .from("assessment_questions")
        .select("*")
        .eq("assessment_id", submission.assessment_id)
        .order("order_index", { ascending: true }),
      params.supabase
        .from("submission_answers")
        .select("*")
        .eq("submission_id", params.submissionId),
      assessment?.class_id
        ? params.supabase
            .from("topics")
            .select("*")
            .eq("class_id", assessment.class_id)
        : Promise.resolve({ data: [] }),
    ]);

  const allQuestions = (qData || []) as AssessmentQuestionRecord[];
  const subQuestions = allQuestions.filter(
    (q) =>
      (!q.target_submission_id && (q.stage ?? 1) === 1) ||
      q.target_submission_id === params.submissionId
  );
  const subAnswers = (ansData || []) as SubmissionAnswerRecord[];

  const totalScorePct = computeSubmissionScorePct(subQuestions, subAnswers);
  const ansByQ = new Map(subAnswers.map((a) => [a.question_id, a]));
  const hasPendingManualAnswer = subQuestions.some((q) => {
    const a = ansByQ.get(q.id);
    if (!a) return false;
    return (
      a.score_pct === null &&
      (a.teacher_override_score === null ||
        a.teacher_override_score === undefined)
    );
  });

  const status: "submitted" | "graded" =
    !hasPendingManualAnswer && totalScorePct !== null ? "graded" : "submitted";

  const improvementSummary = buildStudentImprovementSummary({
    questions: subQuestions,
    answers: subAnswers,
    topics: (topicsData || []) as TopicRecord[],
  });

  const patch = {
    total_score_pct: totalScorePct,
    status,
    graded_at: status === "graded" ? new Date().toISOString() : null,
    improvement_summary: improvementSummary,
  };

  let { error } = await params.supabase
    .from("submissions")
    .update(patch)
    .eq("id", params.submissionId);

  if (error && isMissingColumnError(error)) {
    const retry = await params.supabase
      .from("submissions")
      .update({
        total_score_pct: totalScorePct,
        status,
        graded_at: patch.graded_at,
      })
      .eq("id", params.submissionId);
    error = retry.error;
  }

  return {
    totalScorePct,
    status,
    improvementSummary,
    masteryBand:
      totalScorePct !== null ? classifyMasteryBand(totalScorePct) : null,
  };
}
