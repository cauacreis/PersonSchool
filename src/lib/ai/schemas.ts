import { z } from "zod";
import { repairCorruptedLatex } from "@/lib/math/format-math";

export const TopicCategorySchema = z.enum([
  "prerequisite",
  "core",
  "complementary",
]);

export const BloomLevelSchema = z.enum([
  "remember",
  "understand",
  "apply",
  "analyze",
  "evaluate",
  "create",
]);

export const ExtractedTopicsSchema = z.object({
  suggestedTitle: z
    .string()
    .describe("Título curto e claro para a turma/disciplina em português."),
  topics: z.array(
    z.object({
      title: z.string().describe("Nome objetivo do tópico."),
      description: z
        .string()
        .describe("Resumo de 1 a 2 frases do que o aluno precisa dominar."),
      category: TopicCategorySchema.describe(
        "prerequisite = base anterior necessária; core = conteúdo principal; complementary = aprofundamento."
      ),
      bnccCode: z
        .string()
        .nullable()
        .describe(
          "Código BNCC aplicável apenas se BNCC estiver habilitada e houver correspondência real; caso contrário null."
        ),
      targetBloom: BloomLevelSchema,
    })
  ),
});

export const AssessmentQuestionAISchema = z.object({
  topicIndex: z
    .number()
    .describe("Índice inteiro baseado em zero na lista de tópicos fornecida."),
  questionType: z.enum(["multiple_choice", "open_ended"]),
  bloomLevel: BloomLevelSchema,
  prompt: z
    .string()
    .describe(
      "Enunciado claro, autossuficiente e sem ambiguidade, com todos os dados necessários explícitos."
    ),
  verificationSteps: z
    .string()
    .nullable()
    .describe(
      "Resolução completa passo a passo feita antes do gabarito final, conferindo sinais, contas, unidades e garantindo apenas uma resposta correta."
    ),
  options: z
    .array(
      z.object({
        label: z.string().describe("Texto da alternativa."),
        distractorRationale: z
          .string()
          .describe("Qual erro revela se errada, ou por que está correta."),
      })
    )
    .nullable()
    .describe("4 alternativas para multiple_choice; null para open_ended."),
  correctOptionIndex: z
    .number()
    .nullable()
    .describe("Índice 0..3 da alternativa correta para multiple_choice; null para open_ended."),
  expectedAnswer: z
    .string()
    .nullable()
    .describe("Resposta modelo para open_ended; null para multiple_choice."),
  rubric: z
    .object({
      excellent: z.string().describe("Critério objetivo para nota 85-100."),
      partial: z.string().describe("Critério objetivo para nota 40-84."),
      insufficient: z.string().describe("Critério objetivo para nota 0-39."),
      commonMisconceptions: z
        .array(z.string())
        .describe("Equívocos frequentes a procurar na resposta escrita."),
    })
    .nullable()
    .describe("Rubrica para open_ended; null para multiple_choice."),
  suggestedImageQuery: z
    .string()
    .nullable()
    .describe(
      "Consulta curta para buscar uma imagem/diagrama didático se ajudar na questão (ex: plano inclinado fisica); null se não precisar."
    ),
  points: z.number().describe("Peso da questão (entre 0.5 e 10)."),
});

export const GeneratedAssessmentSchema = z.object({
  title: z.string(),
  instructions: z
    .string()
    .describe("Orientações curtas e acolhedoras para o aluno."),
  questions: z.array(AssessmentQuestionAISchema),
});

export const OpenEndedGradingBatchSchema = z.object({
  results: z.array(
    z.object({
      questionId: z.string(),
      scorePct: z.number().describe("Nota de 0 a 100 aderente à rubrica."),
      feedback: z.string().describe("Comentário curto justificando a nota."),
      detectedMisconceptions: z
        .array(z.string())
        .describe("Lista concisa de equívocos observados. Vazio se não houver."),
      improvementPoints: z
        .array(z.string())
        .describe(
          "1 a 3 orientações diretas para o aluno sobre o que precisa estudar ou corrigir."
        ),
    })
  ),
});

export const SemesterRoadmapSchema = z.object({
  summaryRationale: z
    .string()
    .describe(
      "Síntese de como a carga foi distribuída pelas dificuldades da turma."
    ),
  units: z.array(
    z.object({
      title: z.string(),
      essentialQuestion: z.string().describe("Pergunta essencial da unidade (UbD)."),
      enduringUnderstanding: z.string().describe("Compreensão duradoura da unidade."),
      lessons: z.array(
        z.object({
          lessonNumber: z.number(),
          title: z.string(),
          lessonType: z.enum(["leveling", "core", "review", "assessment"]),
          emphasis: z.enum(["high", "normal", "condensed"]),
          durationMin: z.number(),
          diagnosticRationale: z.string(),
          topicIndexes: z.array(z.number()),
        })
      ),
    })
  ),
});

export const DetailedLessonPlanSchema = z.object({
  objectives: z.array(z.string()).describe("2 a 5 objetivos observáveis."),
  practicalFocus: z
    .string()
    .describe(
      "Sugestão principal de aula prática, experimento, oficina ou aplicação real em sala."
    ),
  boardSummary: z
    .string()
    .describe(
      "Conteúdo estruturado e completo pronto para o professor escrever no quadro (título, conceitos, fórmulas e exemplo-chave)."
    ),
  slideDeck: z.object({
    slideGenerationPrompt: z
      .string()
      .describe(
        "Prompt pronto para colar em geradores de slides (Gamma, Canva, PowerPoint Copilot) com tema, público e estrutura."
      ),
    slides: z.array(
      z.object({
        slideNumber: z.number(),
        title: z.string(),
        bulletPoints: z.array(z.string()),
        visualSuggestion: z
          .string()
          .describe("Sugestão de imagem, gráfico ou esquema visual para o slide."),
      })
    ),
  }),
  siapSummary: z
    .string()
    .describe(
      "Texto objetivo e formal pronto para colar no registro de aula / SIAP de escola pública explicando conteúdo e metodologia aplicada."
    ),
  warmupRetrieval: z.object({
    durationMin: z.number(),
    activity: z.string(),
    priorTopicConnection: z.string(),
    questions: z.array(z.string()),
  }),
  guidedInstruction: z.object({
    durationMin: z.number(),
    chunks: z.array(
      z.object({
        title: z.string(),
        explanation: z.string(),
        misconceptionAddressed: z.string(),
        workedExample: z.string(),
        boardNotes: z.string(),
      })
    ),
  }),
  activePractice: z.object({
    durationMin: z.number(),
    activities: z.array(
      z.object({
        prompt: z.string(),
        expectedSolution: z.string(),
        difficulty: z.enum(["base", "intermediario", "desafio"]),
      })
    ),
    exitTicket: z.object({
      question: z.string(),
      masteryCriteria: z.string(),
    }),
  }),
  homeworkAndSpacing: z.object({
    homeworkSummary: z.string(),
    differentiationSupport: z.string(),
    differentiationChallenge: z.string(),
    spacedReviewHook: z.string(),
  }),
});

export const RefinedRoadmapSchema = z.object({
  summaryOfChanges: z.string(),
  roadmap: SemesterRoadmapSchema,
});

export const RefinedLessonSchema = z.object({
  summaryOfChanges: z.string(),
  title: z.string(),
  emphasis: z.enum(["high", "normal", "condensed"]),
  durationMin: z.number(),
  diagnosticRationale: z.string(),
  planContent: DetailedLessonPlanSchema,
});

export const RefinedAssessmentSchema = z.object({
  summaryOfChanges: z.string(),
  assessment: GeneratedAssessmentSchema,
});

export const AssessmentAuditSchema = z.object({
  fixes: z.array(
    z.object({
      questionIndex: z
        .number()
        .describe("Índice baseado em zero da questão que precisa de correção."),
      issueFound: z
        .string()
        .describe("Erro matemático, ambiguidade, dado faltante ou duplicata detectada."),
      correctedQuestion: AssessmentQuestionAISchema,
    })
  ),
});

export type NormalizedAssessmentQuestion = Omit<
  z.infer<typeof AssessmentQuestionAISchema>,
  "verificationSteps"
> & {
  verificationSteps: string | null;
};

export function normalizeSingleQuestion(
  q: Omit<
    z.infer<typeof AssessmentQuestionAISchema>,
    "verificationSteps"
  > & {
    verificationSteps?: string | null;
  }
): NormalizedAssessmentQuestion {
  const topicIndex = Math.max(0, Math.round(q.topicIndex || 0));
  const points = Math.max(0.5, Math.min(10, Number(q.points) || 1));
  const prompt = repairCorruptedLatex(q.prompt || "");
  const verificationSteps = q.verificationSteps
    ? repairCorruptedLatex(q.verificationSteps)
    : null;

  if (q.questionType === "multiple_choice") {
    const rawOpts =
      Array.isArray(q.options) && q.options.length > 0
        ? q.options
        : [{ label: "Alternativa A", distractorRationale: "Gerada" }];
    const opts = rawOpts.map((opt) => ({
      ...opt,
      label: repairCorruptedLatex(opt.label || ""),
      distractorRationale: repairCorruptedLatex(opt.distractorRationale || ""),
    }));
    const idxRaw =
      typeof q.correctOptionIndex === "number" ? q.correctOptionIndex : 0;
    const correctOptionIndex = Math.max(
      0,
      Math.min(opts.length - 1, Math.round(idxRaw))
    );
    return {
      ...q,
      prompt,
      verificationSteps,
      topicIndex,
      points,
      options: opts,
      correctOptionIndex,
      expectedAnswer: null,
      rubric: null,
    };
  }

  return {
    ...q,
    prompt,
    verificationSteps,
    topicIndex,
    points,
    options: null,
    correctOptionIndex: null,
    expectedAnswer: repairCorruptedLatex(
      q.expectedAnswer || "Resposta esperada."
    ),
    rubric: q.rubric
      ? {
          excellent: repairCorruptedLatex(q.rubric.excellent),
          partial: repairCorruptedLatex(q.rubric.partial),
          insufficient: repairCorruptedLatex(q.rubric.insufficient),
          commonMisconceptions: (q.rubric.commonMisconceptions || []).map((m) =>
            repairCorruptedLatex(m)
          ),
        }
      : {
          excellent: "Responde completamente com justificativa correta.",
          partial: "Apresenta a ideia principal com lacunas pontuais.",
          insufficient: "Não resolve ou demonstra erro conceitual central.",
          commonMisconceptions: [],
        },
  };
}

export function normalizeGeneratedAssessment(raw: {
  title: string;
  instructions: string;
  questions: (Omit<
    z.infer<typeof AssessmentQuestionAISchema>,
    "verificationSteps"
  > & {
    verificationSteps?: string | null;
  })[];
}) {
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) {
    throw new Error("A IA não retornou nenhuma questão válida.");
  }

  return {
    title: repairCorruptedLatex(raw.title.trim()) || "Avaliação",
    instructions:
      repairCorruptedLatex(raw.instructions.trim()) ||
      "Leia cada questão com atenção.",
    questions: raw.questions.map(normalizeSingleQuestion),
  };
}

export function normalizeSemesterRoadmap(
  raw: z.infer<typeof SemesterRoadmapSchema>,
  defaultDurationMin = 50
): z.infer<typeof SemesterRoadmapSchema> {
  if (!Array.isArray(raw.units) || raw.units.length === 0) {
    throw new Error("O roadmap gerado não possui unidades.");
  }

  let runningNumber = 1;
  const units = raw.units.map((u) => {
    if (!Array.isArray(u.lessons) || u.lessons.length === 0) {
      throw new Error(`A unidade "${u.title}" foi gerada sem aulas.`);
    }
    return {
      ...u,
      lessons: u.lessons.map((l) => ({
        ...l,
        lessonNumber: runningNumber++,
        durationMin: Math.max(
          15,
          Math.min(240, Math.round(l.durationMin || defaultDurationMin))
        ),
        topicIndexes:
          Array.isArray(l.topicIndexes) && l.topicIndexes.length > 0
            ? l.topicIndexes.map((idx) => Math.max(0, Math.round(idx)))
            : [0],
      })),
    };
  });

  return {
    summaryRationale: raw.summaryRationale,
    units,
  };
}

export function normalizeLessonPlan(
  raw: z.infer<typeof DetailedLessonPlanSchema>
): z.infer<typeof DetailedLessonPlanSchema> {
  const objectives =
    raw.objectives.length > 0
      ? raw.objectives
      : ["Compreender o conceito central da aula"];

  const chunks =
    raw.guidedInstruction.chunks.length > 0
      ? raw.guidedInstruction.chunks.map((c) => ({
          title: repairCorruptedLatex(c.title),
          explanation: repairCorruptedLatex(c.explanation),
          misconceptionAddressed: repairCorruptedLatex(
            c.misconceptionAddressed
          ),
          workedExample: repairCorruptedLatex(c.workedExample),
          boardNotes: repairCorruptedLatex(c.boardNotes),
        }))
      : [
          {
            title: "Conceito central",
            explanation: "Apresentação guiada do conteúdo.",
            misconceptionAddressed: "Erros frequentes identificados.",
            workedExample: "Exemplo passo a passo.",
            boardNotes: "Resumo para o quadro.",
          },
        ];

  const defaultBoard = chunks
    .map((c) => `${c.title}\n${c.boardNotes}`)
    .join("\n\n");

  const slides =
    raw.slideDeck?.slides && raw.slideDeck.slides.length > 0
      ? raw.slideDeck.slides.map((s, idx) => ({
          slideNumber: idx + 1,
          title: s.title || `Slide ${idx + 1}`,
          bulletPoints:
            Array.isArray(s.bulletPoints) && s.bulletPoints.length > 0
              ? s.bulletPoints
              : ["Ponto principal do tema"],
          visualSuggestion:
            s.visualSuggestion || "Esquema visual ilustrativo do tema",
        }))
      : [
          {
            slideNumber: 1,
            title: chunks[0].title,
            bulletPoints: objectives.slice(0, 3),
            visualSuggestion: "Imagem introdutória conectada ao cotidiano",
          },
        ];

  return {
    objectives,
    practicalFocus: repairCorruptedLatex(
      raw.practicalFocus?.trim() ||
        "Dinâmica prática em duplas aplicando o conceito em situações do cotidiano."
    ),
    boardSummary: repairCorruptedLatex(raw.boardSummary?.trim() || defaultBoard),
    slideDeck: {
      slideGenerationPrompt:
        raw.slideDeck?.slideGenerationPrompt?.trim() ||
        `Crie uma apresentação didática clara com ${slides.length} slides sobre ${chunks[0].title}, incluindo exemplos visuais e exercícios práticos.`,
      slides,
    },
    siapSummary:
      raw.siapSummary?.trim() ||
      `Aula ministrada com foco em ${objectives[0]}, por meio de exposição dialogada no quadro, resolução guiada de exemplos e atividade prática em sala.`,
    warmupRetrieval: {
      ...raw.warmupRetrieval,
      activity: repairCorruptedLatex(raw.warmupRetrieval.activity),
      priorTopicConnection: repairCorruptedLatex(
        raw.warmupRetrieval.priorTopicConnection
      ),
      durationMin: Math.max(
        3,
        Math.min(30, Math.round(raw.warmupRetrieval.durationMin || 8))
      ),
      questions:
        raw.warmupRetrieval.questions.length > 0
          ? raw.warmupRetrieval.questions.map(repairCorruptedLatex)
          : ["Qual conceito da aula anterior conecta com o tema de hoje?"],
    },
    guidedInstruction: {
      durationMin: Math.max(
        5,
        Math.min(120, Math.round(raw.guidedInstruction.durationMin || 20))
      ),
      chunks,
    },
    activePractice: {
      ...raw.activePractice,
      durationMin: Math.max(
        5,
        Math.min(120, Math.round(raw.activePractice.durationMin || 18))
      ),
      activities:
        raw.activePractice.activities.length > 0
          ? raw.activePractice.activities.map((a) => ({
              ...a,
              prompt: repairCorruptedLatex(a.prompt),
              expectedSolution: repairCorruptedLatex(a.expectedSolution),
            }))
          : [
              {
                prompt: "Exercício prático em sala",
                expectedSolution: "Resolução comentada",
                difficulty: "base",
              },
            ],
      exitTicket: {
        question: repairCorruptedLatex(
          raw.activePractice.exitTicket?.question || "Resumo rápido da aula"
        ),
        masteryCriteria: repairCorruptedLatex(
          raw.activePractice.exitTicket?.masteryCriteria ||
            "Resolve corretamente explicando o raciocínio."
        ),
      },
    },
    homeworkAndSpacing: raw.homeworkAndSpacing,
  };
}
