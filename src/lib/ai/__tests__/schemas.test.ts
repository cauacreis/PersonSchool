import { describe, expect, it } from "vitest";
import {
  DetailedLessonPlanSchema,
  ExtractedTopicsSchema,
  GeneratedAssessmentSchema,
  normalizeGeneratedAssessment,
  normalizeSemesterRoadmap,
  OpenEndedGradingBatchSchema,
  SemesterRoadmapSchema,
} from "@/lib/ai/schemas";

describe("AI pedagogical Zod schemas", () => {
  it("validates extracted topics structure", () => {
    const parsed = ExtractedTopicsSchema.parse({
      suggestedTitle: "Matemática 1º Ano",
      topics: [
        {
          title: "Frações",
          description: "Operações básicas",
          category: "prerequisite",
          bnccCode: null,
          targetBloom: "apply",
        },
        {
          title: "Função Afim",
          description: "Taxa de variação e gráfico",
          category: "core",
          bnccCode: "EM13MAT302",
          targetBloom: "analyze",
        },
        {
          title: "Modelagem Linear",
          description: "Aplicações financeiras",
          category: "complementary",
          bnccCode: null,
          targetBloom: "create",
        },
      ],
    });
    expect(parsed.topics).toHaveLength(3);
  });

  it("normalizes generated assessment, clamps bounds, and rejects empty questions", () => {
    const empty = GeneratedAssessmentSchema.parse({
      title: "Diagnóstico",
      instructions: "Leia com atenção",
      questions: [],
    });
    expect(() => normalizeGeneratedAssessment(empty)).toThrow();

    const normalized = normalizeGeneratedAssessment({
      title: "Diagnóstico",
      instructions: "Leia",
      questions: [
        {
          topicIndex: -2,
          questionType: "multiple_choice",
          bloomLevel: "apply",
          prompt: "Quanto é 1/2 + 1/2?",
          options: [
            { label: "1", distractorRationale: "Correta" },
            { label: "2/4", distractorRationale: "Somou denominadores" },
          ],
          correctOptionIndex: 99,
          expectedAnswer: "ignorado",
          rubric: null,
          suggestedImageQuery: null,
          points: 999,
        },
      ],
    });
    expect(normalized.questions[0].topicIndex).toBe(0);
    expect(normalized.questions[0].correctOptionIndex).toBe(1);
    expect(normalized.questions[0].points).toBe(10);
    expect(normalized.questions[0].expectedAnswer).toBeNull();
  });

  it("validates detailed 5-block lesson plan", () => {
    const parsed = DetailedLessonPlanSchema.parse({
      objectives: ["Identificar coeficiente angular", "Resolver problemas"],
      practicalFocus: "Experimento prático com medição de rampas.",
      boardSummary: "Função afim: y = ax + b",
      slideDeck: {
        slideGenerationPrompt: "Crie 4 slides sobre função afim.",
        slides: [
          {
            slideNumber: 1,
            title: "Taxa de variação",
            bulletPoints: ["Definição de a", "Exemplo prático"],
            visualSuggestion: "Gráfico de reta crescente",
          },
        ],
      },
      siapSummary: "Aula expositiva dialogada e prática sobre função afim.",
      warmupRetrieval: {
        durationMin: 8,
        activity: "Quadro rápido sem consulta",
        priorTopicConnection: "Retoma razão e proporção",
        questions: ["O que é razão?", "Como simplificar 6/8?"],
      },
      guidedInstruction: {
        durationMin: 20,
        chunks: [
          {
            title: "Leitura do coeficiente angular",
            explanation: "Variação de y sobre x.",
            misconceptionAddressed: "Inversão de x/y",
            workedExample: "(6-2)/(3-1) = 2",
            boardNotes: "a = Δy / Δx",
          },
        ],
      },
      activePractice: {
        durationMin: 18,
        activities: [
          {
            prompt: "Calcule a taxa entre (1,2) e (4,8)",
            expectedSolution: "a = 2",
            difficulty: "base",
          },
          {
            prompt: "Interprete a reta decrescente",
            expectedSolution: "a < 0",
            difficulty: "intermediario",
          },
        ],
        exitTicket: {
          question: "Qual o valor de a em y = -3x + 5?",
          masteryCriteria: "Identifica -3 corretamente",
        },
      },
      homeworkAndSpacing: {
        homeworkSummary: "Lista com 4 exercícios",
        differentiationSupport: "Exemplos guiados de divisão",
        differentiationChallenge: "Modelar tarifa progressiva",
        spacedReviewHook: "Retomar na aula 5",
      },
    });
    expect(parsed.guidedInstruction.chunks[0].boardNotes).toBe("a = Δy / Δx");
  });

  it("validates semester roadmap and grading batch schemas", () => {
    const roadmap = normalizeSemesterRoadmap(
      SemesterRoadmapSchema.parse({
        summaryRationale: "Foco inicial em frações",
        units: [
          {
            title: "Unidade 1",
            essentialQuestion: "Como modelar fenômenos?",
            enduringUnderstanding: "Relações lineares",
            lessons: [
              {
                lessonNumber: 99,
                title: "Nivelamento",
                lessonType: "leveling",
                emphasis: "high",
                durationMin: 50,
                diagnosticRationale: "Média de 34%",
                topicIndexes: [0],
              },
            ],
          },
        ],
      })
    );
    expect(roadmap.units[0].lessons[0].lessonNumber).toBe(1);
    expect(roadmap.units[0].lessons[0].lessonType).toBe("leveling");

    const batch = OpenEndedGradingBatchSchema.parse({
      results: [
        {
          questionId: "q2",
          scorePct: 75,
          feedback: "Boa resolução",
          detectedMisconceptions: [],
          improvementPoints: ["Explicar a unidade de medida no final"],
        },
      ],
    });
    expect(batch.results[0].scorePct).toBe(75);
  });
});
