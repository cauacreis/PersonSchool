import { describe, expect, it } from "vitest";
import {
  buildAssessmentDocxBuffer,
  buildLessonDocxBuffer,
  buildRoadmapDocxBuffer,
  formatMathForDocx,
} from "../docx-generator";
import type {
  AssessmentQuestionRecord,
  ClassRecord,
  LessonRecord,
  MasteryReport,
  RoadmapUnitRecord,
} from "@/types/domain";

const now = "2026-12-03T12:00:00.000Z";

function expectValidDocxZip(buf: Buffer) {
  expect(Buffer.isBuffer(buf)).toBe(true);
  expect(buf.byteLength).toBeGreaterThan(500);
  // ZIP magic bytes: PK\x03\x04
  expect(buf[0]).toBe(0x50);
  expect(buf[1]).toBe(0x4b);
  expect(buf[2]).toBe(0x03);
  expect(buf[3]).toBe(0x04);
}

describe("docx generator", () => {
  it("converts LaTeX math to readable Unicode for Word", () => {
    expect(formatMathForDocx("$-3 + 2 \\times \\frac{1}{2}$")).toBe(
      "-3 + 2 × (1)/(2)"
    );
    expect(formatMathForDocx("\\(9 \\times 10^-6\\)")).toBe("9 × 10⁻⁶");
  });

  it("generates a valid .docx ZIP buffer for a lesson plan", async () => {
    const lesson: LessonRecord = {
      id: "l1",
      class_id: "c1",
      unit_id: "u1",
      lesson_number: 1,
      title: "Frações na prática",
      lesson_type: "leveling",
      emphasis: "high",
      duration_min: 50,
      diagnostic_rationale: "Turma acertou 34% no diagnóstico.",
      topic_ids: [],
      status: "detailed",
      teacher_notes: "Usar tiras de papel.",
      created_at: now,
      updated_at: now,
      plan_content: {
        objectives: ["Compreender frações equivalentes"],
        practicalFocus: "Divisão de tiras de cartolina em partes iguais.",
        boardSummary: "Fração = parte / todo",
        slideDeck: {
          slideGenerationPrompt: "Crie 4 slides sobre frações",
          slides: [
            {
              slideNumber: 1,
              title: "O que é fração",
              bulletPoints: ["Numerador e denominador"],
              visualSuggestion: "Barra dividida em quartos",
            },
          ],
        },
        siapSummary: "Aula expositiva e prática sobre frações.",
        warmupRetrieval: {
          durationMin: 8,
          activity: "Pergunta relâmpago",
          priorTopicConnection: "Divisão inteira",
          questions: ["Quanto é metade de 1/2?"],
        },
        guidedInstruction: {
          durationMin: 22,
          chunks: [
            {
              title: "Soma de frações",
              explanation: "Igualar denominadores.",
              misconceptionAddressed: "Somar denominadores",
              workedExample: "1/2 + 1/4 = 3/4",
              boardNotes: "MMC dos denominadores",
            },
          ],
        },
        activePractice: {
          durationMin: 17,
          activities: [
            {
              prompt: "Calcule $\\frac{1}{2} + \\frac{1}{3}$",
              expectedSolution: "5/6",
              difficulty: "base",
            },
          ],
          exitTicket: {
            question: "Quanto é 1/4 + 1/4?",
            masteryCriteria: "Responde 1/2 ou 2/4.",
          },
        },
        homeworkAndSpacing: {
          homeworkSummary: "Lista com 4 exercícios",
          differentiationSupport: "Material concreto",
          differentiationChallenge: "Frações mistas",
          spacedReviewHook: "Retomar na aula 4",
        },
      },
    };

    const buf = await buildLessonDocxBuffer({
      subject: "Matemática",
      classTitle: "1º Ano B",
      unitTitle: "Unidade 1",
      lesson,
    });
    expectValidDocxZip(buf);
  });

  it("generates a valid .docx ZIP buffer for a semester roadmap", async () => {
    const classRecord: ClassRecord = {
      id: "c1",
      teacher_id: "t1",
      title: "1º Ano B",
      subject: "Matemática",
      education_level: "Ensino Médio",
      bncc_enabled: false,
      syllabus_raw: "",
      source_filename: null,
      total_lessons: 2,
      lesson_duration_min: 50,
      lessons_per_week: 2,
      consecutive_lessons: 1,
      status: "roadmap_ready",
      created_at: now,
      updated_at: now,
    };

    const units: RoadmapUnitRecord[] = [
      {
        id: "u1",
        class_id: "c1",
        title: "Fundamentos",
        essential_question: "Por que frações importam?",
        enduring_understanding: "Representam partes de um todo.",
        order_index: 0,
        created_at: now,
        updated_at: now,
      },
    ];

    const lessons: LessonRecord[] = [
      {
        id: "l1",
        class_id: "c1",
        unit_id: "u1",
        lesson_number: 1,
        title: "Reforço em frações",
        lesson_type: "leveling",
        emphasis: "high",
        duration_min: 50,
        diagnostic_rationale: "Média 34%",
        topic_ids: [],
        status: "planned",
        plan_content: null,
        teacher_notes: "",
        created_at: now,
        updated_at: now,
      },
    ];

    const mastery: MasteryReport = {
      classAveragePct: 54,
      totalStudents: 10,
      submittedCount: 10,
      gradedCount: 10,
      topicMasteries: [],
      studentProfiles: [],
    };

    const buf = await buildRoadmapDocxBuffer({
      classRecord,
      units,
      lessons,
      mastery,
    });
    expectValidDocxZip(buf);
  });

  it("generates valid .docx ZIP buffers for assessment student and teacher versions", async () => {
    const questions: AssessmentQuestionRecord[] = [
      {
        id: "q1",
        assessment_id: "a1",
        topic_id: null,
        order_index: 0,
        question_type: "multiple_choice",
        bloom_level: "apply",
        prompt: "Quanto é $\\frac{1}{2} + \\frac{1}{2}$?",
        options: [
          { label: "1", distractorRationale: "Correta" },
          { label: "2/4", distractorRationale: "Somou denominadores" },
        ],
        correct_option_index: 0,
        expected_answer: null,
        rubric: null,
        points: 2,
        created_at: now,
      },
      {
        id: "q2",
        assessment_id: "a1",
        topic_id: null,
        order_index: 1,
        question_type: "open_ended",
        bloom_level: "analyze",
        prompt: "Explique como somar frações com denominadores diferentes.",
        options: null,
        correct_option_index: null,
        expected_answer: "Encontrar denominador comum (MMC).",
        rubric: {
          excellent: "Explica MMC e equivalência.",
          partial: "Cita apenas denominador igual.",
          insufficient: "Soma numeradores e denominadores.",
          commonMisconceptions: ["Somar denominadores"],
        },
        points: 3,
        created_at: now,
      },
    ];

    const assessment = {
      title: "Diagnóstico Inicial",
      instructions: "Resolva com atenção.",
      assessment_type: "diagnostic" as const,
      share_code: "ABC12345",
    };

    const studentBuf = await buildAssessmentDocxBuffer({
      assessment,
      classTitle: "1º Ano B",
      subject: "Matemática",
      questions,
      mode: "student",
      institutionalHeader: {
        institution: "Escola Estadual Modelo",
        teacherName: "Prof. Ana",
        headerNote: "Turno Matutino",
      },
    });
    expectValidDocxZip(studentBuf);

    const teacherBuf = await buildAssessmentDocxBuffer({
      assessment,
      classTitle: "1º Ano B",
      subject: "Matemática",
      questions,
      mode: "teacher",
    });
    expectValidDocxZip(teacherBuf);
    // Teacher version includes answer key table and rubrics so it is larger
    expect(teacherBuf.byteLength).toBeGreaterThan(studentBuf.byteLength);
  });
});
