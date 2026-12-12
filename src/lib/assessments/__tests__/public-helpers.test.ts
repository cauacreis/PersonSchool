import { describe, expect, it } from "vitest";
import {
  buildStudentFeedbackPayload,
  normalizePersonName,
} from "../public-helpers";
import type {
  AssessmentQuestionRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
} from "@/types/domain";

const now = "2026-12-03T12:00:00.000Z";

const questions: AssessmentQuestionRecord[] = [
  {
    id: "q1",
    assessment_id: "a1",
    topic_id: null,
    order_index: 0,
    question_type: "multiple_choice",
    bloom_level: "apply",
    prompt: "Quanto é 1/2 + 1/2?",
    options: [
      { label: "1", distractorRationale: "Correta" },
      { label: "2/4", distractorRationale: "Somou os denominadores" },
    ],
    correct_option_index: 0,
    expected_answer: null,
    rubric: null,
    points: 1,
    created_at: now,
  },
];

const answers: SubmissionAnswerRecord[] = [
  {
    id: "ans1",
    submission_id: "sub1",
    question_id: "q1",
    selected_option_index: 1,
    written_answer: null,
    score_pct: 0,
    mastery_band: "critical",
    ai_feedback: "Somou os denominadores",
    detected_misconceptions: ["Somou os denominadores"],
    improvement_points: ["Encontre o MMC antes de somar frações."],
    teacher_override_score: null,
    teacher_override_note: null,
    updated_at: now,
  },
];

describe("public assessment helpers", () => {
  it("normalizes student names consistently across accents and casing", () => {
    expect(normalizePersonName("  João   Ávila ")).toBe("joao avila");
  });

  it("hides answer keys on attempt 1 of 3 when retakes are enabled, then reveals after finalizing", () => {
    const baseSub: SubmissionRecord = {
      id: "sub1",
      assessment_id: "a1",
      student_id: "st1",
      session_token_hash: "hash",
      status: "graded",
      total_score_pct: 0,
      started_at: now,
      submitted_at: now,
      graded_at: now,
      attempt_number: 1,
      finalized_by_student: false,
    };

    const attempt1 = buildStudentFeedbackPayload({
      assessment: {
        allow_student_feedback: true,
        allow_retakes: true,
        max_attempts: 3,
      },
      submission: baseSub,
      questions,
      answers,
    });

    expect(attempt1.finalized).toBe(false);
    expect(attempt1.canRetake).toBe(true);
    expect(attempt1.feedbackItems[0].correctOptionIndex).toBeNull();
    expect(attempt1.feedbackItems[0].correctOptionLabel).toBeNull();
    expect(attempt1.feedbackItems[0].improvementPoints).toEqual([
      "Encontre o MMC antes de somar frações.",
    ]);

    const finalizedEarly = buildStudentFeedbackPayload({
      assessment: {
        allow_student_feedback: true,
        allow_retakes: true,
        max_attempts: 3,
      },
      submission: { ...baseSub, finalized_by_student: true },
      questions,
      answers,
    });

    expect(finalizedEarly.finalized).toBe(true);
    expect(finalizedEarly.canRetake).toBe(false);
    expect(finalizedEarly.feedbackItems[0].correctOptionIndex).toBe(0);
    expect(finalizedEarly.feedbackItems[0].correctOptionLabel).toBe("1");

    const attempt3 = buildStudentFeedbackPayload({
      assessment: {
        allow_student_feedback: true,
        allow_retakes: true,
        max_attempts: 3,
      },
      submission: { ...baseSub, attempt_number: 3 },
      questions,
      answers,
    });

    expect(attempt3.finalized).toBe(true);
    expect(attempt3.feedbackItems[0].correctOptionLabel).toBe("1");
  });

  it("prefers teacher_override_score/note and indicates pending manual grading in student feedback", () => {
    const manualQ: AssessmentQuestionRecord = {
      ...questions[0],
      id: "q2",
      question_type: "open_ended",
      options: null,
      correct_option_index: null,
      expected_answer: "Resposta esperada",
      manual_grading: true,
    };

    const payload = buildStudentFeedbackPayload({
      assessment: {
        allow_student_feedback: true,
        allow_retakes: false,
        max_attempts: 1,
      },
      submission: {
        id: "sub1",
        assessment_id: "a1",
        student_id: "st1",
        session_token_hash: "hash",
        status: "submitted",
        total_score_pct: 90,
        started_at: now,
        submitted_at: now,
        graded_at: null,
      },
      questions: [questions[0], manualQ],
      answers: [
        {
          ...answers[0],
          teacher_override_score: 90,
          teacher_override_note: "Considerado correto pela revisão do professor",
        },
        {
          id: "ans2",
          submission_id: "sub1",
          question_id: "q2",
          selected_option_index: null,
          written_answer: "Texto do aluno",
          score_pct: null,
          mastery_band: null,
          ai_feedback: null,
          detected_misconceptions: [],
          teacher_override_score: null,
          teacher_override_note: null,
          updated_at: now,
        },
      ],
    });

    expect(payload.feedbackItems[0].scorePct).toBe(90);
    expect(payload.feedbackItems[0].feedback).toContain(
      "Considerado correto pela revisão do professor"
    );
    expect(payload.feedbackItems[1].scorePct).toBeNull();
    expect(payload.feedbackItems[1].pendingManual).toBe(true);
  });
});
