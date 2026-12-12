import { buildStudentImprovementSummary } from "@/lib/assessments/grading";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  PublicQuestionPayload,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

export function normalizePersonName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function toPublicQuestions(
  questions: AssessmentQuestionRecord[],
  topicMap: Map<string, string>
): PublicQuestionPayload[] {
  return questions.map((q) => ({
    id: q.id,
    orderIndex: q.order_index,
    questionType: q.question_type,
    prompt: q.prompt,
    options:
      q.question_type === "multiple_choice" && Array.isArray(q.options)
        ? q.options.map((opt) => ({ label: opt.label }))
        : null,
    points: Number(q.points),
    topicTitle: q.topic_id ? topicMap.get(q.topic_id) || null : null,
    imageUrl: q.image_url ?? null,
    imageCaption: q.image_caption ?? null,
    stage: q.stage ?? 1,
  }));
}

export function isSubmissionFinalizedForStudent(
  assessment: Pick<AssessmentRecord, "allow_retakes" | "max_attempts">,
  submission: Pick<SubmissionRecord, "attempt_number" | "finalized_by_student">
): boolean {
  if (!assessment.allow_retakes) return true;
  const maxAttempts = assessment.max_attempts ?? 3;
  const attemptNum = submission.attempt_number ?? 1;
  return Boolean(submission.finalized_by_student) || attemptNum >= maxAttempts;
}

export function buildStudentFeedbackPayload(params: {
  assessment: Pick<
    AssessmentRecord,
    "allow_student_feedback" | "allow_retakes" | "max_attempts"
  >;
  submission: SubmissionRecord;
  questions: AssessmentQuestionRecord[];
  answers: SubmissionAnswerRecord[];
  topics?: TopicRecord[];
}) {
  const finalized = isSubmissionFinalizedForStudent(
    params.assessment,
    params.submission
  );
  const attemptNumber = params.submission.attempt_number ?? 1;
  const maxAttempts = params.assessment.allow_retakes
    ? params.assessment.max_attempts ?? 3
    : 1;

  const showDetails = params.assessment.allow_student_feedback;
  const showAnswerKey = showDetails && finalized;

  const answerByQ = new Map(params.answers.map((a) => [a.question_id, a]));
  const improvementSummary =
    params.submission.improvement_summary ||
    buildStudentImprovementSummary({
      questions: params.questions,
      answers: params.answers,
      topics: params.topics,
    });

  const feedbackItems = showDetails
    ? params.questions.map((q) => {
        const a = answerByQ.get(q.id);
        const correctOptLabel =
          showAnswerKey &&
          q.question_type === "multiple_choice" &&
          typeof q.correct_option_index === "number" &&
          Array.isArray(q.options) &&
          q.options[q.correct_option_index]
            ? q.options[q.correct_option_index].label
            : null;

        const effectiveScore =
          a?.teacher_override_score ?? a?.score_pct ?? null;
        const pendingManual =
          Boolean(q.manual_grading) && effectiveScore === null;
        const teacherNote = a?.teacher_override_note?.trim() || null;
        const displayFeedback = teacherNote
          ? a?.ai_feedback
            ? `${teacherNote} (${a.ai_feedback})`
            : teacherNote
          : a?.ai_feedback ??
            (pendingManual
              ? "Aguardando correção manual do professor."
              : null);

        return {
          questionId: q.id,
          scorePct: effectiveScore,
          pendingManual,
          feedback: displayFeedback,
          improvementPoints: Array.isArray(a?.improvement_points)
            ? a.improvement_points
            : [],
          correctOptionIndex: showAnswerKey ? q.correct_option_index : null,
          correctOptionLabel: correctOptLabel,
          expectedAnswer: showAnswerKey ? q.expected_answer : null,
        };
      })
    : [];

  return {
    finalized,
    attemptNumber,
    maxAttempts,
    canRetake:
      Boolean(params.assessment.allow_retakes) &&
      !finalized &&
      attemptNumber < maxAttempts,
    totalScorePct: showDetails ? params.submission.total_score_pct : null,
    improvementSummary: showDetails ? improvementSummary : null,
    feedbackItems,
  };
}
