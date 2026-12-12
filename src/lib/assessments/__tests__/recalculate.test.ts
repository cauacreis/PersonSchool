import { describe, expect, it } from "vitest";
import { buildSubmissionRecalculationPlan } from "@/lib/assessments/recalculate";
import type {
  AssessmentQuestionRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

const now = "2026-12-12T10:00:00.000Z";

const topics: TopicRecord[] = [
  {
    id: "t1",
    class_id: "c1",
    title: "Frações",
    description: "Operações com frações",
    category: "core",
    bncc_code: null,
    target_bloom: "apply",
    order_index: 0,
    created_at: now,
  },
];

describe("post-submission quiz recalculation & manual grading", () => {
  it("recalculates multiple choice answers when correct_option_index and points change while preserving manual overrides", () => {
    const updatedQuestions: AssessmentQuestionRecord[] = [
      {
        id: "q1",
        assessment_id: "a1",
        topic_id: "t1",
        order_index: 0,
        question_type: "multiple_choice",
        bloom_level: "apply",
        prompt: "Quanto é 2 + 2?",
        options: [
          { label: "3", distractorRationale: "Erro de soma" },
          { label: "4", distractorRationale: "Correta" },
        ],
        // Teacher fixed answer key from 0 -> 1
        correct_option_index: 1,
        expected_answer: null,
        rubric: null,
        points: 2,
        manual_grading: false,
        created_at: now,
      },
      {
        id: "q2",
        assessment_id: "a1",
        topic_id: "t1",
        order_index: 1,
        question_type: "multiple_choice",
        bloom_level: "apply",
        prompt: "Quanto é 3 + 3?",
        options: [{ label: "5" }, { label: "6" }],
        correct_option_index: 1,
        expected_answer: null,
        rubric: null,
        points: 1,
        manual_grading: false,
        created_at: now,
      },
    ];

    const submissions: SubmissionRecord[] = [
      {
        id: "sub-1",
        assessment_id: "a1",
        student_id: "st-1",
        session_token_hash: "h1",
        status: "graded",
        total_score_pct: 50,
        started_at: now,
        submitted_at: now,
        graded_at: now,
      },
      {
        id: "sub-2",
        assessment_id: "a1",
        student_id: "st-2",
        session_token_hash: "h2",
        status: "graded",
        total_score_pct: 50,
        started_at: now,
        submitted_at: now,
        graded_at: now,
      },
    ];

    const answers: SubmissionAnswerRecord[] = [
      // Student 1 marked option 1 (was wrong before, now right!)
      {
        id: "a1",
        submission_id: "sub-1",
        question_id: "q1",
        selected_option_index: 1,
        written_answer: null,
        score_pct: 0,
        mastery_band: "critical",
        ai_feedback: "Erro de soma",
        detected_misconceptions: ["Erro de soma"],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
      {
        id: "a2",
        submission_id: "sub-1",
        question_id: "q2",
        selected_option_index: 1,
        written_answer: null,
        score_pct: 100,
        mastery_band: "proficient",
        ai_feedback: "Alternativa correta selecionada.",
        detected_misconceptions: [],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
      // Student 2 marked option 0 (now wrong), EXCEPT teacher manually set override 80% on q1
      {
        id: "a3",
        submission_id: "sub-2",
        question_id: "q1",
        selected_option_index: 0,
        written_answer: null,
        score_pct: 100,
        mastery_band: "proficient",
        ai_feedback: "Alternativa correta selecionada.",
        detected_misconceptions: [],
        teacher_override_score: 80,
        teacher_override_note: "Anulada parcialmente",
        updated_at: now,
      },
      {
        id: "a4",
        submission_id: "sub-2",
        question_id: "q2",
        selected_option_index: 0,
        written_answer: null,
        score_pct: 0,
        mastery_band: "critical",
        ai_feedback: "Alternativa incorreta selecionada.",
        detected_misconceptions: [],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
    ];

    const plan = buildSubmissionRecalculationPlan({
      allQuestions: updatedQuestions,
      submissions,
      answers,
      topics,
    });

    // Both q1 answers should be updated in answerUpserts
    expect(plan.answerUpserts).toHaveLength(2);
    expect(plan.preservedManualOverrides).toBe(1);

    const a1Update = plan.answerUpserts.find((u) => u.question_id === "q1" && u.submission_id === "sub-1")!;
    expect(a1Update.score_pct).toBe(100);
    expect(a1Update.mastery_band).toBe("proficient");

    // Student 2's manual override keeps mastery_band proficient (>= 75) even though auto score_pct became 0
    const a3Update = plan.answerUpserts.find((u) => u.question_id === "q1" && u.submission_id === "sub-2")!;
    expect(a3Update.score_pct).toBe(0);
    expect(a3Update.mastery_band).toBe("proficient");

    // sub-1 should now be 100%, sub-2 weighted average = (2 * 80% + 1 * 0%) / 3 = 53.33%
    const sub1Patch = plan.submissionPatches.find((p) => p.id === "sub-1")!;
    const sub2Patch = plan.submissionPatches.find((p) => p.id === "sub-2")!;
    expect(sub1Patch.total_score_pct).toBe(100);
    expect(sub2Patch.total_score_pct).toBe(53.33);
  });

  it("keeps submission status as submitted while any manual_grading answer has no score", () => {
    const manualQuestions: AssessmentQuestionRecord[] = [
      {
        id: "q1",
        assessment_id: "a1",
        topic_id: "t1",
        order_index: 0,
        question_type: "multiple_choice",
        bloom_level: "apply",
        prompt: "Objetiva",
        options: [{ label: "A" }, { label: "B" }],
        correct_option_index: 0,
        expected_answer: null,
        rubric: null,
        points: 1,
        manual_grading: false,
        created_at: now,
      },
      {
        id: "q2",
        assessment_id: "a1",
        topic_id: "t1",
        order_index: 1,
        question_type: "open_ended",
        bloom_level: "analyze",
        prompt: "Dissertativa manual",
        options: null,
        correct_option_index: null,
        expected_answer: "Explicação do aluno",
        rubric: null,
        points: 1,
        manual_grading: true,
        created_at: now,
      },
    ];

    const submissions: SubmissionRecord[] = [
      {
        id: "sub-1",
        assessment_id: "a1",
        student_id: "st-1",
        session_token_hash: "h1",
        status: "graded",
        total_score_pct: 100,
        started_at: now,
        submitted_at: now,
        graded_at: now,
      },
    ];

    const answers: SubmissionAnswerRecord[] = [
      {
        id: "a1",
        submission_id: "sub-1",
        question_id: "q1",
        selected_option_index: 0,
        written_answer: null,
        score_pct: 100,
        mastery_band: "proficient",
        ai_feedback: "Alternativa correta selecionada.",
        detected_misconceptions: [],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
      {
        id: "a2",
        submission_id: "sub-1",
        question_id: "q2",
        selected_option_index: null,
        written_answer: "Minha justificativa",
        score_pct: null,
        mastery_band: null,
        ai_feedback: "Aguardando correção manual do professor.",
        detected_misconceptions: [],
        teacher_override_score: null,
        teacher_override_note: null,
        updated_at: now,
      },
    ];

    const plan = buildSubmissionRecalculationPlan({
      allQuestions: manualQuestions,
      submissions,
      answers,
      topics,
    });

    expect(plan.submissionPatches).toHaveLength(1);
    expect(plan.submissionPatches[0].status).toBe("submitted");
    expect(plan.submissionPatches[0].total_score_pct).toBe(100);
  });
});
