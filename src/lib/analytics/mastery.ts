import type {
  AssessmentQuestionRecord,
  LessonEmphasis,
  MasteryBand,
  MasteryReport,
  StudentMasteryProfile,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicMasterySummary,
  TopicRecord,
} from "@/types/domain";

export function classifyMasteryBand(scorePct: number): MasteryBand {
  if (scorePct < 50) return "critical";
  if (scorePct < 75) return "developing";
  return "proficient";
}

export function gradeMultipleChoice(
  selectedOptionIndex: number | null | undefined,
  correctOptionIndex: number | null | undefined
): { scorePct: number; masteryBand: MasteryBand } {
  if (
    typeof selectedOptionIndex !== "number" ||
    typeof correctOptionIndex !== "number"
  ) {
    return { scorePct: 0, masteryBand: "critical" };
  }
  const isCorrect = selectedOptionIndex === correctOptionIndex;
  return {
    scorePct: isCorrect ? 100 : 0,
    masteryBand: isCorrect ? "proficient" : "critical",
  };
}

export function resolveEffectiveAnswerScore(
  answer: Pick<SubmissionAnswerRecord, "teacher_override_score" | "score_pct">
): number | null {
  if (
    typeof answer.teacher_override_score === "number" &&
    !Number.isNaN(answer.teacher_override_score)
  ) {
    return Math.max(0, Math.min(100, answer.teacher_override_score));
  }
  if (typeof answer.score_pct === "number" && !Number.isNaN(answer.score_pct)) {
    return Math.max(0, Math.min(100, answer.score_pct));
  }
  return null;
}

export function computeSubmissionScorePct(
  questions: Pick<AssessmentQuestionRecord, "id" | "points">[],
  answers: Pick<
    SubmissionAnswerRecord,
    "question_id" | "teacher_override_score" | "score_pct"
  >[]
): number | null {
  if (questions.length === 0) return null;
  const answerMap = new Map(answers.map((a) => [a.question_id, a]));

  let earnedPoints = 0;
  let totalPoints = 0;
  let hasAnyGraded = false;

  for (const question of questions) {
    const pts = question.points > 0 ? question.points : 1;
    totalPoints += pts;
    const ans = answerMap.get(question.id);
    if (!ans) continue;
    const score = resolveEffectiveAnswerScore(ans);
    if (score !== null) {
      hasAnyGraded = true;
      earnedPoints += pts * (score / 100);
    }
  }

  if (!hasAnyGraded || totalPoints <= 0) return null;
  return Math.round((earnedPoints / totalPoints) * 10000) / 100;
}

function recommendEmphasis(
  avgPct: number | null,
  category: TopicRecord["category"]
): LessonEmphasis {
  if (avgPct === null) return "normal";
  if (avgPct < 55 || (category === "prerequisite" && avgPct < 70)) {
    return "high";
  }
  if (avgPct >= 82 && category !== "prerequisite") {
    return "condensed";
  }
  return "normal";
}

function computePriorityScore(
  avgPct: number | null,
  category: TopicRecord["category"]
): number {
  if (avgPct === null) {
    return category === "prerequisite" ? 55 : category === "core" ? 50 : 30;
  }
  const gap = 100 - avgPct;
  const categoryMultiplier =
    category === "prerequisite" ? 1.25 : category === "core" ? 1.1 : 0.85;
  return Math.round(gap * categoryMultiplier * 10) / 10;
}

export interface ComputeMasteryInput {
  topics: TopicRecord[];
  questions: AssessmentQuestionRecord[];
  students: StudentRecord[];
  submissions: SubmissionRecord[];
  answers: SubmissionAnswerRecord[];
}

export function computeMasteryReport({
  topics,
  questions,
  students,
  submissions,
  answers,
}: ComputeMasteryInput): MasteryReport {
  const questionById = new Map(questions.map((q) => [q.id, q]));
  const submissionById = new Map(submissions.map((s) => [s.id, s]));

  // Only consider the latest submitted or graded submission per (student, assessment)
  // so 3-attempt retakes do not inflate class headcount or double-count topic scores.
  const latestByStudentAssessment = new Map<string, SubmissionRecord>();
  for (const sub of submissions) {
    if (sub.status !== "submitted" && sub.status !== "graded") continue;
    const key = `${sub.student_id}:${sub.assessment_id}`;
    const existing = latestByStudentAssessment.get(key);
    if (!existing) {
      latestByStudentAssessment.set(key, sub);
      continue;
    }
    const subAttempt = sub.attempt_number ?? 1;
    const extAttempt = existing.attempt_number ?? 1;
    const subTime = new Date(sub.submitted_at || sub.started_at).getTime();
    const extTime = new Date(existing.submitted_at || existing.started_at).getTime();
    if (subAttempt > extAttempt || (subAttempt === extAttempt && subTime > extTime)) {
      latestByStudentAssessment.set(key, sub);
    }
  }

  const validSubmissionIds = new Set(
    [...latestByStudentAssessment.values()].map((s) => s.id)
  );

  // Group scores by (topicId -> studentId -> list of scores) so multiple questions on same topic average per student first
  const topicStudentScores = new Map<string, Map<string, number[]>>();
  const topicMisconceptions = new Map<string, Map<string, number>>();
  const studentTopicScores = new Map<string, Map<string, number[]>>();
  const studentAllScores = new Map<string, number[]>();

  for (const answer of answers) {
    if (!validSubmissionIds.has(answer.submission_id)) continue;
    const submission = submissionById.get(answer.submission_id);
    const question = questionById.get(answer.question_id);
    if (!submission || !question) continue;

    const score = resolveEffectiveAnswerScore(answer);
    if (score === null) continue;

    // Student overall tracking
    const sScores = studentAllScores.get(submission.student_id) ?? [];
    sScores.push(score);
    studentAllScores.set(submission.student_id, sScores);

    if (!question.topic_id) continue;

    // Topic -> Student tracking
    let byStudent = topicStudentScores.get(question.topic_id);
    if (!byStudent) {
      byStudent = new Map();
      topicStudentScores.set(question.topic_id, byStudent);
    }
    const perStudent = byStudent.get(submission.student_id) ?? [];
    perStudent.push(score);
    byStudent.set(submission.student_id, perStudent);

    // Student -> Topic tracking
    let byTopic = studentTopicScores.get(submission.student_id);
    if (!byTopic) {
      byTopic = new Map();
      studentTopicScores.set(submission.student_id, byTopic);
    }
    const perTopic = byTopic.get(question.topic_id) ?? [];
    perTopic.push(score);
    byTopic.set(question.topic_id, perTopic);

    // Misconceptions aggregation
    if (Array.isArray(answer.detected_misconceptions)) {
      let miscMap = topicMisconceptions.get(question.topic_id);
      if (!miscMap) {
        miscMap = new Map();
        topicMisconceptions.set(question.topic_id, miscMap);
      }
      for (const item of answer.detected_misconceptions) {
        const clean = typeof item === "string" ? item.trim() : "";
        if (!clean) continue;
        miscMap.set(clean, (miscMap.get(clean) ?? 0) + 1);
      }
    }
  }

  const orderedTopics = [...topics].sort(
    (a, b) => a.order_index - b.order_index
  );
  const topicTitleMap = new Map(orderedTopics.map((t) => [t.id, t.title]));

  const topicMasteries: TopicMasterySummary[] = orderedTopics.map((topic) => {
    const byStudent = topicStudentScores.get(topic.id);
    const studentAverages: number[] = [];

    let criticalCount = 0;
    let developingCount = 0;
    let proficientCount = 0;

    if (byStudent) {
      for (const scores of byStudent.values()) {
        const avg = scores.reduce((acc, v) => acc + v, 0) / scores.length;
        studentAverages.push(avg);
        const band = classifyMasteryBand(avg);
        if (band === "critical") criticalCount += 1;
        else if (band === "developing") developingCount += 1;
        else proficientCount += 1;
      }
    }

    const averagePct =
      studentAverages.length > 0
        ? Math.round(
            (studentAverages.reduce((a, b) => a + b, 0) /
              studentAverages.length) *
              10
          ) / 10
        : null;

    const miscMap = topicMisconceptions.get(topic.id);
    const topMisconceptions = miscMap
      ? [...miscMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([text, count]) => ({ text, count }))
      : [];

    return {
      topicId: topic.id,
      title: topic.title,
      category: topic.category,
      bnccCode: topic.bncc_code,
      averagePct,
      band: averagePct === null ? "unmeasured" : classifyMasteryBand(averagePct),
      criticalCount,
      developingCount,
      proficientCount,
      sampleSize: studentAverages.length,
      priorityScore: computePriorityScore(averagePct, topic.category),
      recommendedEmphasis: recommendEmphasis(averagePct, topic.category),
      topMisconceptions,
    };
  });

  const studentProfiles: StudentMasteryProfile[] = students.map((student) => {
    const scores = studentAllScores.get(student.id) ?? [];
    const overallPct =
      scores.length > 0
        ? Math.round(
            (scores.reduce((a, b) => a + b, 0) / scores.length) * 10
          ) / 10
        : null;

    const studentSubs = submissions
      .filter((s) => s.student_id === student.id && validSubmissionIds.has(s.id))
      .sort(
        (a, b) =>
          new Date(b.submitted_at || b.started_at).getTime() -
          new Date(a.submitted_at || a.started_at).getTime()
      );

    const byTopic = studentTopicScores.get(student.id);
    const topicRows: { topicId: string; title: string; avgPct: number }[] = [];
    if (byTopic) {
      for (const [topicId, vals] of byTopic.entries()) {
        const avgPct =
          Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
        topicRows.push({
          topicId,
          title: topicTitleMap.get(topicId) || "Tópico",
          avgPct,
        });
      }
    }

    const weakTopics = topicRows
      .filter((r) => r.avgPct < 60)
      .sort((a, b) => a.avgPct - b.avgPct)
      .slice(0, 4);

    const strongTopics = topicRows
      .filter((r) => r.avgPct >= 75)
      .sort((a, b) => b.avgPct - a.avgPct)
      .slice(0, 4);

    return {
      studentId: student.id,
      displayName: student.display_name,
      externalIdentifier: student.external_identifier,
      overallPct,
      band:
        overallPct === null ? "unmeasured" : classifyMasteryBand(overallPct),
      assessmentsCompleted: studentSubs.length,
      weakTopics,
      strongTopics,
      latestSubmissionId: studentSubs[0]?.id ?? null,
    };
  });

  const measuredStudents = studentProfiles.filter((s) => s.overallPct !== null);
  const classAveragePct =
    measuredStudents.length > 0
      ? Math.round(
          (measuredStudents.reduce((acc, s) => acc + (s.overallPct ?? 0), 0) /
            measuredStudents.length) *
            10
        ) / 10
      : null;

  const effectiveSubmissions = [...latestByStudentAssessment.values()];
  const submittedCount = effectiveSubmissions.length;
  const gradedCount = effectiveSubmissions.filter(
    (s) => s.status === "graded"
  ).length;

  return {
    classAveragePct,
    totalStudents: students.length,
    submittedCount,
    gradedCount,
    topicMasteries,
    studentProfiles,
  };
}
