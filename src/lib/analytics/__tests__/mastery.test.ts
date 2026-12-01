import { describe, expect, it } from "vitest";
import {
  classifyMasteryBand,
  computeMasteryReport,
  computeSubmissionScorePct,
  gradeMultipleChoice,
} from "@/lib/analytics/mastery";
import type {
  AssessmentQuestionRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

const now = "2026-12-01T10:00:00.000Z";

const topics: TopicRecord[] = [
  {
    id: "t-prereq",
    class_id: "c1",
    title: "Frações básicas",
    description: "Soma e subtração de frações",
    category: "prerequisite",
    bncc_code: null,
    target_bloom: "apply",
    order_index: 0,
    created_at: now,
  },
  {
    id: "t-core",
    class_id: "c1",
    title: "Equação de 1º grau",
    description: "Isolar incógnita",
    category: "core",
    bncc_code: "EF07MA18",
    target_bloom: "apply",
    order_index: 1,
    created_at: now,
  },
];

const questions: AssessmentQuestionRecord[] = [
  {
    id: "q1",
    assessment_id: "a1",
    topic_id: "t-prereq",
    order_index: 0,
    question_type: "multiple_choice",
    bloom_level: "apply",
    prompt: "Quanto é 1/2 + 1/3?",
    options: [
      { label: "2/5", distractorRationale: "Somou numerador e denominador" },
      { label: "5/6", distractorRationale: "Correta" },
    ],
    correct_option_index: 1,
    expected_answer: null,
    rubric: null,
    points: 1,
    created_at: now,
  },
  {
    id: "q2",
    assessment_id: "a1",
    topic_id: "t-core",
    order_index: 1,
    question_type: "open_ended",
    bloom_level: "apply",
    prompt: "Resolva 2x + 4 = 10",
    options: null,
    correct_option_index: null,
    expected_answer: "x = 3",
    rubric: null,
    points: 2,
    created_at: now,
  },
];

const students: StudentRecord[] = [
  {
    id: "s1",
    class_id: "c1",
    display_name: "Ana Paula",
    external_identifier: null,
    created_at: now,
  },
  {
    id: "s2",
    class_id: "c1",
    display_name: "Bruno Costa",
    external_identifier: "2026-02",
    created_at: now,
  },
];

const submissions: SubmissionRecord[] = [
  {
    id: "sub1",
    assessment_id: "a1",
    student_id: "s1",
    session_token_hash: "h1",
    status: "graded",
    total_score_pct: 66.67,
    started_at: now,
    submitted_at: now,
    graded_at: now,
  },
  {
    id: "sub2",
    assessment_id: "a1",
    student_id: "s2",
    session_token_hash: "h2",
    status: "graded",
    total_score_pct: 50,
    started_at: now,
    submitted_at: now,
    graded_at: now,
  },
  {
    id: "sub-draft",
    assessment_id: "a1",
    student_id: "s2",
    session_token_hash: "h3",
    status: "in_progress",
    total_score_pct: null,
    started_at: now,
    submitted_at: null,
    graded_at: null,
  },
];

describe("mastery analytics engine", () => {
  it("classifies mastery bands accurately", () => {
    expect(classifyMasteryBand(0)).toBe("critical");
    expect(classifyMasteryBand(49.9)).toBe("critical");
    expect(classifyMasteryBand(50)).toBe("developing");
    expect(classifyMasteryBand(74.9)).toBe("developing");
    expect(classifyMasteryBand(75)).toBe("proficient");
    expect(classifyMasteryBand(100)).toBe("proficient");
  });

  it("grades multiple choice deterministically", () => {
    expect(gradeMultipleChoice(1, 1)).toEqual({
      scorePct: 100,
      masteryBand: "proficient",
    });
    expect(gradeMultipleChoice(0, 1)).toEqual({
      scorePct: 0,
      masteryBand: "critical",
    });
    expect(gradeMultipleChoice(null, 1)).toEqual({
      scorePct: 0,
      masteryBand: "critical",
    });
  });

  it("prioritizes teacher_override_score over AI score_pct", () => {
    const answers: SubmissionAnswerRecord[] = [
      {
        id: "ans1",
        submission_id: "sub1",
        question_id: "q1",
        selected_option_index: 0,
        written_answer: null,
        score_pct: 0,
        mastery_band: "critical",
        ai_feedback: "Errou fração",
        detected_misconceptions: ["Somou denominadores"],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
      {
        id: "ans2",
        submission_id: "sub1",
        question_id: "q2",
        selected_option_index: null,
        written_answer: "x = 3",
        score_pct: 50,
        mastery_band: "developing",
        ai_feedback: "Faltou explicar",
        detected_misconceptions: [],
        teacher_override_score: 100,
        teacher_override_note: "Considerado correto",
        updated_at: now,
      },
      {
        id: "ans3",
        submission_id: "sub2",
        question_id: "q1",
        selected_option_index: 0,
        written_answer: null,
        score_pct: 0,
        mastery_band: "critical",
        ai_feedback: null,
        detected_misconceptions: ["Somou denominadores"],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
      {
        id: "ans4",
        submission_id: "sub2",
        question_id: "q2",
        selected_option_index: null,
        written_answer: "x = 7",
        score_pct: 25,
        mastery_band: "critical",
        ai_feedback: "Inverteu sinal",
        detected_misconceptions: ["Trocou sinal ao isolar"],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
      // In-progress answer should be ignored
      {
        id: "ans5",
        submission_id: "sub-draft",
        question_id: "q1",
        selected_option_index: 1,
        written_answer: null,
        score_pct: 100,
        mastery_band: "proficient",
        ai_feedback: null,
        detected_misconceptions: [],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
    ];

    const subScore = computeSubmissionScorePct(questions, answers.slice(0, 2));
    // q1 (1 pt * 0%) + q2 (2 pts * 100% override) = 2 / 3 = 66.67%
    expect(subScore).toBe(66.67);

    const report = computeMasteryReport({
      topics,
      questions,
      students,
      submissions,
      answers,
    });

    expect(report.submittedCount).toBe(2);
    expect(report.gradedCount).toBe(2);

    const prereq = report.topicMasteries.find((t) => t.topicId === "t-prereq")!;
    expect(prereq.averagePct).toBe(0);
    expect(prereq.band).toBe("critical");
    expect(prereq.criticalCount).toBe(2);
    expect(prereq.recommendedEmphasis).toBe("high");
    expect(prereq.topMisconceptions[0]).toEqual({
      text: "Somou denominadores",
      count: 2,
    });

    const core = report.topicMasteries.find((t) => t.topicId === "t-core")!;
    // s1=100 (override), s2=25 -> avg 62.5
    expect(core.averagePct).toBe(62.5);
    expect(core.band).toBe("developing");
    expect(core.proficientCount).toBe(1);
    expect(core.criticalCount).toBe(1);

    // Prerequisite with 0% must rank higher priority than core with 62.5%
    expect(prereq.priorityScore).toBeGreaterThan(core.priorityScore);
  });
});
