import { generateText, Output } from "ai";
import type { z } from "zod";
import { getAiModelCandidates } from "./client";
import { recordAiUsageLog, type AiUsageActionType } from "./usage-logger";
import {
  buildDiagnosticPrompt,
  buildExtractTopicsPrompt,
  buildGradingBatchPrompt,
  buildLessonPackagePrompt,
  buildQuestionAuditPrompt,
  buildQuickLessonPrompt,
  buildRoadmapPrompt,
  buildTargetedAssessmentPrompt,
  formatMasteryForPrompt,
  formatTopicsForPrompt,
  PEDAGOGICAL_SYSTEM_PROMPT,
} from "./prompts";
import { auditAssessmentQuestions } from "./question-validator";
import {
  AssessmentAuditSchema,
  AssessmentQuestionAISchema,
  DetailedLessonPlanSchema,
  ExtractedTopicsSchema,
  GeneratedAssessmentSchema,
  type NormalizedAssessmentQuestion,
  normalizeGeneratedAssessment,
  normalizeLessonPlan,
  normalizeSemesterRoadmap,
  normalizeSingleQuestion,
  OpenEndedGradingBatchSchema,
  RefinedAssessmentSchema,
  RefinedLessonSchema,
  RefinedRoadmapSchema,
  SemesterRoadmapSchema,
} from "./schemas";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  AssessmentType,
  LessonPlanContent,
  LessonRecord,
  MasteryReport,
  TopicRecord,
} from "@/types/domain";

const TOTAL_AI_BUDGET_MS = 52_000;
const MAX_QUEUE_PASSES = 3;

const FALLBACK_STATUS_CODES = new Set([
  400, 401, 402, 403, 404, 408, 413, 422, 429, 500, 502, 503, 504,
]);

export function formatFriendlyAiError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = raw.toLowerCase();

  if (
    lower.includes("nenhum provedor de ia configurado") ||
    lower.includes("api key") ||
    lower.includes("unauthorized") ||
    lower.includes("401")
  ) {
    return "O serviço de inteligência artificial não está configurado no servidor no momento.";
  }
  if (
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("unavailable") ||
    lower.includes("503")
  ) {
    return "Os servidores de IA estão com alta demanda agora, mesmo após novas tentativas automáticas. Aguarde alguns segundos e tente novamente.";
  }
  if (
    lower.includes("rate limit") ||
    lower.includes("quota") ||
    lower.includes("too many requests") ||
    lower.includes("429")
  ) {
    return "Limite temporário de uso da IA atingido. Aguarde alguns segundos e tente novamente.";
  }
  if (lower.includes("timeout") || lower.includes("aborted")) {
    return "A geração demorou mais que o esperado após tentativas automáticas. Tente gerar com um texto mais objetivo ou tente novamente.";
  }
  if (
    lower.includes("noobjectgenerated") ||
    lower.includes("jsonparse") ||
    lower.includes("typevalidation")
  ) {
    return "A resposta da IA veio fora do formato esperado mesmo após novas tentativas. Tente novamente em instantes.";
  }
  if (raw && !/[a-z]{3,}\s+[a-z]{3,}\s+[a-z]{3,}/i.test(raw)) {
    return raw;
  }
  return "Não foi possível concluir a geração automática agora, mesmo após novas tentativas. Tente novamente em instantes.";
}

function shouldFallbackModelError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as {
    statusCode?: unknown;
    name?: unknown;
    message?: unknown;
    cause?: { statusCode?: unknown; name?: unknown; message?: unknown };
  };

  if (
    (typeof errObj.statusCode === "number" &&
      FALLBACK_STATUS_CODES.has(errObj.statusCode)) ||
    (typeof errObj.cause?.statusCode === "number" &&
      FALLBACK_STATUS_CODES.has(errObj.cause.statusCode))
  ) {
    return true;
  }

  const message =
    error instanceof Error ? error.message : String(errObj.message || "");
  const causeMsg = String(errObj.cause?.message || "");
  const combined = `${String(errObj.name || "")} ${String(
    errObj.cause?.name || ""
  )} ${message} ${causeMsg}`.toLowerCase();

  return (
    combined.includes("noobjectgenerated") ||
    combined.includes("jsonparse") ||
    combined.includes("typevalidation") ||
    combined.includes("apicall") ||
    combined.includes("unavailable") ||
    combined.includes("high demand") ||
    combined.includes("no longer available") ||
    combined.includes("overloaded") ||
    combined.includes("rate limit") ||
    combined.includes("quota") ||
    combined.includes("too many requests") ||
    combined.includes("token") ||
    combined.includes("payload too large") ||
    combined.includes("structured output") ||
    combined.includes("response_format") ||
    combined.includes("timeout") ||
    combined.includes("aborted") ||
    combined.includes("503") ||
    combined.includes("429") ||
    combined.includes("413")
  );
}

async function sleepMs(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateStructured<SCHEMA extends z.ZodTypeAny>(
  schema: SCHEMA,
  prompt: string,
  options?: {
    temperature?: number;
    deadline?: number;
    maxPasses?: number;
    telemetry?: { teacherId?: string | null; actionType: AiUsageActionType };
  }
): Promise<z.infer<SCHEMA>> {
  const candidates = getAiModelCandidates();
  const deadline = options?.deadline ?? Date.now() + TOTAL_AI_BUDGET_MS;
  const maxPasses = options?.maxPasses ?? MAX_QUEUE_PASSES;
  let lastError: unknown;

  for (let pass = 0; pass < maxPasses; pass++) {
    if (pass > 0) {
      const remainingBeforePass = deadline - Date.now();
      if (remainingBeforePass < 5_000) break;
      await sleepMs(Math.min(900 * pass, remainingBeforePass - 4_000));
    }

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      const remainingMs = deadline - Date.now();
      if (remainingMs < 3_000) {
        break;
      }

      const startedAt = Date.now();
      try {
        const { output, usage } = await generateText({
          model: candidate.model,
          system: PEDAGOGICAL_SYSTEM_PROMPT,
          output: Output.object({ schema }),
          prompt,
          ...(options?.temperature !== undefined
            ? { temperature: options.temperature }
            : {}),
          ...(candidate.providerOptions
            ? { providerOptions: candidate.providerOptions }
            : {}),
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(
            Math.min(candidate.timeoutMs, remainingMs)
          ),
        });
        if (options?.telemetry) {
          void recordAiUsageLog({
            teacherId: options.telemetry.teacherId,
            actionType: options.telemetry.actionType,
            provider: candidate.provider,
            modelId: candidate.id,
            inputTokens: usage?.inputTokens ?? 0,
            outputTokens: usage?.outputTokens ?? 0,
            latencyMs: Date.now() - startedAt,
            success: true,
          });
        }
        return output as z.infer<SCHEMA>;
      } catch (error) {
        lastError = error;
        if (options?.telemetry) {
          void recordAiUsageLog({
            teacherId: options.telemetry.teacherId,
            actionType: options.telemetry.actionType,
            provider: candidate.provider,
            modelId: candidate.id,
            inputTokens: 0,
            outputTokens: 0,
            latencyMs: Date.now() - startedAt,
            success: false,
          });
        }
        const canRetry = shouldFallbackModelError(error);
        const hasMoreInQueue = i < candidates.length - 1;
        const hasMorePasses = pass < maxPasses - 1;
        if (canRetry && (hasMoreInQueue || hasMorePasses)) {
          const reason =
            error instanceof Error ? error.message.slice(0, 120) : "transient";
          console.warn(
            `[PersonSchool AI] (tentativa ${pass + 1}/${maxPasses}) ${candidate.provider}/${candidate.id} falhou (${reason}); tentando próximo modelo/rodada.`
          );
          continue;
        }
        throw new Error(formatFriendlyAiError(error));
      }
    }
  }

  throw new Error(formatFriendlyAiError(lastError));
}

async function verifyAndFixAssessmentQuestionsAI(params: {
  subject: string;
  educationLevel?: string | null;
  questions: NormalizedAssessmentQuestion[];
  deadline: number;
  teacherId?: string | null;
}): Promise<NormalizedAssessmentQuestion[]> {
  const deterministicIssues = auditAssessmentQuestions(params.questions);
  const remainingMs = params.deadline - Date.now();

  // Só pula o passe de auditoria se não houver falhas estruturais e o tempo já estiver apertado
  if (deterministicIssues.length === 0 && remainingMs < 15_000) {
    return params.questions;
  }
  if (remainingMs < 4_500) {
    return params.questions;
  }

  try {
    const audit = await generateStructured(
      AssessmentAuditSchema,
      buildQuestionAuditPrompt({
        subject: params.subject,
        educationLevel: params.educationLevel,
        questions: params.questions,
        deterministicIssues,
      }),
      {
        temperature: 0.15,
        deadline: params.deadline,
        maxPasses: 1,
        telemetry: {
          teacherId: params.teacherId,
          actionType: "audit_questions",
        },
      }
    );

    if (!audit?.fixes || audit.fixes.length === 0) {
      return params.questions;
    }

    const updated = [...params.questions];
    for (const fix of audit.fixes) {
      const idx = Math.round(fix.questionIndex);
      if (idx < 0 || idx >= updated.length || !fix.correctedQuestion) continue;
      const original = updated[idx];
      updated[idx] = normalizeSingleQuestion({
        ...fix.correctedQuestion,
        topicIndex: original.topicIndex,
        questionType: original.questionType,
        points: original.points,
      });
    }
    return updated;
  } catch (err) {
    console.warn(
      "[PersonSchool AI] Auditoria automática ignorada por erro transitório:",
      err instanceof Error ? err.message.slice(0, 100) : "unknown"
    );
    return params.questions;
  }
}

export async function extractCurriculumTopicsAI(params: {
  subject: string;
  educationLevel?: string | null;
  bnccEnabled: boolean;
  totalLessons: number;
  syllabusText: string;
  teacherId?: string | null;
}) {
  const result = await generateStructured(
    ExtractedTopicsSchema,
    buildExtractTopicsPrompt(params),
    {
      telemetry: {
        teacherId: params.teacherId,
        actionType: "extract_topics",
      },
    }
  );
  if (!result.topics || result.topics.length === 0) {
    throw new Error("A IA não identificou tópicos suficientes na ementa.");
  }
  return result;
}

export async function generateDiagnosticAssessmentAI(params: {
  subject: string;
  educationLevel?: string | null;
  topics: TopicRecord[];
  questionCount?: number;
  teacherId?: string | null;
}) {
  const deadline = Date.now() + TOTAL_AI_BUDGET_MS;
  const raw = await generateStructured(
    GeneratedAssessmentSchema,
    buildDiagnosticPrompt({
      ...params,
      questionCount: params.questionCount ?? 10,
    }),
    {
      temperature: 0.35,
      deadline,
      telemetry: {
        teacherId: params.teacherId,
        actionType: "diagnostic",
      },
    }
  );
  const normalized = normalizeGeneratedAssessment(raw);
  const verifiedQuestions = await verifyAndFixAssessmentQuestionsAI({
    subject: params.subject,
    educationLevel: params.educationLevel,
    questions: normalized.questions,
    deadline,
    teacherId: params.teacherId,
  });
  return {
    ...normalized,
    questions: verifiedQuestions,
  };
}

export async function gradeOpenEndedAnswersAI(params: {
  subject: string;
  items: {
    questionId: string;
    prompt: string;
    expectedAnswer: string | null;
    rubric: unknown;
    studentAnswer: string;
  }[];
  teacherId?: string | null;
}) {
  if (params.items.length === 0) {
    return { results: [] };
  }

  const raw = await generateStructured(
    OpenEndedGradingBatchSchema,
    buildGradingBatchPrompt(params),
    {
      temperature: 0.2,
      telemetry: {
        teacherId: params.teacherId,
        actionType: "grade_open_ended",
      },
    }
  );
  return {
    results: raw.results.map((item) => ({
      ...item,
      scorePct: Math.max(0, Math.min(100, Math.round(item.scorePct))),
    })),
  };
}

export async function generateSemesterRoadmapAI(params: {
  subject: string;
  educationLevel?: string | null;
  totalLessons: number;
  lessonDurationMin: number;
  lessonsPerWeek?: number;
  consecutiveLessons?: number;
  topics: TopicRecord[];
  mastery: MasteryReport;
  teacherId?: string | null;
}) {
  const raw = await generateStructured(
    SemesterRoadmapSchema,
    buildRoadmapPrompt(params),
    {
      telemetry: {
        teacherId: params.teacherId,
        actionType: "roadmap",
      },
    }
  );
  return normalizeSemesterRoadmap(raw, params.lessonDurationMin);
}

export async function generateTargetedAssessmentAI(params: {
  subject: string;
  educationLevel?: string | null;
  assessmentType: AssessmentType;
  titleHint?: string;
  questionCount: number;
  topics: TopicRecord[];
  focusTopicIndexes: number[];
  mastery: MasteryReport;
  lessonContext?: string;
  avoidPrompts?: string[];
  studentFocusNote?: string;
  teacherId?: string | null;
}) {
  const deadline = Date.now() + TOTAL_AI_BUDGET_MS;
  const raw = await generateStructured(
    GeneratedAssessmentSchema,
    buildTargetedAssessmentPrompt(params),
    {
      temperature: 0.35,
      deadline,
      telemetry: {
        teacherId: params.teacherId,
        actionType: "targeted_assessment",
      },
    }
  );
  const normalized = normalizeGeneratedAssessment(raw);
  const verifiedQuestions = await verifyAndFixAssessmentQuestionsAI({
    subject: params.subject,
    educationLevel: params.educationLevel,
    questions: normalized.questions,
    deadline,
    teacherId: params.teacherId,
  });
  return {
    ...normalized,
    questions: verifiedQuestions,
  };
}

export async function generateLessonPackageAI(params: {
  subject: string;
  educationLevel?: string | null;
  lesson: LessonRecord;
  unitTitle: string;
  essentialQuestion: string;
  topics: TopicRecord[];
  mastery: MasteryReport;
  previousLessonsSummary: string;
  includeAssessment: boolean;
  teacherId?: string | null;
}) {
  const topicIndexMap = new Map(params.topics.map((t, i) => [t.id, i]));
  const focusIndexes = (params.lesson.topic_ids || [])
    .map((id) => topicIndexMap.get(id))
    .filter((idx): idx is number => typeof idx === "number");

  const assessmentType: AssessmentType =
    params.lesson.lesson_type === "review"
      ? "review"
      : params.lesson.lesson_type === "assessment"
        ? "exam"
        : "homework";

  const planPromise = generateStructured(
    DetailedLessonPlanSchema,
    buildLessonPackagePrompt(params),
    {
      temperature: 0.45,
      telemetry: {
        teacherId: params.teacherId,
        actionType: "lesson_package",
      },
    }
  ).then(normalizeLessonPlan);

  const homeworkPromise = params.includeAssessment
    ? generateTargetedAssessmentAI({
        subject: params.subject,
        educationLevel: params.educationLevel,
        assessmentType,
        titleHint: `Atividade — Aula ${params.lesson.lesson_number}: ${params.lesson.title}`,
        questionCount: 4,
        topics: params.topics,
        focusTopicIndexes:
          focusIndexes.length > 0
            ? focusIndexes
            : params.topics.map((_, idx) => idx),
        mastery: params.mastery,
        lessonContext: `Aula ${params.lesson.lesson_number} (${params.unitTitle}): ${params.lesson.title}`,
        teacherId: params.teacherId,
      })
    : Promise.resolve(null);

  const [planContent, linkedHomework] = await Promise.all([
    planPromise,
    homeworkPromise,
  ]);

  return {
    planContent,
    linkedHomework,
  };
}

export async function refineRoadmapAI(params: {
  subject: string;
  totalLessons: number;
  lessonDurationMin: number;
  topics: TopicRecord[];
  mastery: MasteryReport;
  currentUnits: {
    title: string;
    essential_question: string;
    enduring_understanding: string;
    lessons: LessonRecord[];
  }[];
  instruction: string;
  teacherId?: string | null;
}) {
  const raw = await generateStructured(
    RefinedRoadmapSchema,
    `Aplique a modificação solicitada pelo professor ao roadmap do semestre abaixo, mantendo rigor pedagógico e numeração contínua das aulas.

Disciplina: ${params.subject}
Carga alvo: ${params.totalLessons} aulas de ${params.lessonDurationMin} min (pode ajustar se o professor pedir explicitamente).
Pedido do professor: "${params.instruction}"

Tópicos indexados:
${formatTopicsForPrompt(params.topics)}

Dados reais da turma:
${formatMasteryForPrompt(params.mastery)}

Roadmap atual:
${JSON.stringify(
  params.currentUnits.map((u) => ({
    title: u.title,
    essentialQuestion: u.essential_question,
    enduringUnderstanding: u.enduring_understanding,
    lessons: u.lessons.map((l) => ({
      lessonNumber: l.lesson_number,
      title: l.title,
      lessonType: l.lesson_type,
      emphasis: l.emphasis,
      durationMin: l.duration_min,
      diagnosticRationale: l.diagnostic_rationale,
      topicIds: l.topic_ids,
    })),
  }))
)}`,
    {
      telemetry: {
        teacherId: params.teacherId,
        actionType: "refine_roadmap",
      },
    }
  );
  return {
    summaryOfChanges: raw.summaryOfChanges,
    roadmap: normalizeSemesterRoadmap(raw.roadmap, params.lessonDurationMin),
  };
}

export async function refineLessonAI(params: {
  subject: string;
  topics: TopicRecord[];
  mastery: MasteryReport;
  lesson: LessonRecord;
  currentPlan: LessonPlanContent | null;
  instruction: string;
  teacherId?: string | null;
}) {
  const raw = await generateStructured(
    RefinedLessonSchema,
    `Aplique a modificação solicitada pelo professor ao plano desta aula específica, mantendo os 5 blocos estruturados completos.

Disciplina: ${params.subject}
Pedido do professor: "${params.instruction}"

Dados reais da turma:
${formatMasteryForPrompt(params.mastery)}

Aula atual:
${JSON.stringify({
  lessonNumber: params.lesson.lesson_number,
  title: params.lesson.title,
  emphasis: params.lesson.emphasis,
  durationMin: params.lesson.duration_min,
  diagnosticRationale: params.lesson.diagnostic_rationale,
  planContent: params.currentPlan,
})}`,
    {
      telemetry: {
        teacherId: params.teacherId,
        actionType: "refine_lesson",
      },
    }
  );
  return {
    ...raw,
    durationMin: Math.max(15, Math.min(240, Math.round(raw.durationMin || 50))),
    planContent: normalizeLessonPlan(raw.planContent),
  };
}

export async function refineAssessmentAI(params: {
  subject: string;
  topics: TopicRecord[];
  mastery: MasteryReport;
  assessment: AssessmentRecord;
  questions: AssessmentQuestionRecord[];
  instruction: string;
  teacherId?: string | null;
}) {
  const topicIndexMap = new Map(params.topics.map((t, i) => [t.id, i]));
  const deadline = Date.now() + TOTAL_AI_BUDGET_MS;
  const raw = await generateStructured(
    RefinedAssessmentSchema,
    `Aplique a modificação solicitada pelo professor à avaliação abaixo. Preserve o vínculo com os topicIndex corretos. Preencha verificationSteps conferindo contas e gabarito antes de responder.

Disciplina: ${params.subject}
Tipo: ${params.assessment.assessment_type}
Pedido do professor: "${params.instruction}"

Tópicos indexados:
${formatTopicsForPrompt(params.topics)}

Dados reais da turma:
${formatMasteryForPrompt(params.mastery)}

Avaliação atual:
${JSON.stringify({
  title: params.assessment.title,
  instructions: params.assessment.instructions,
  questions: params.questions.map((q) => ({
    topicIndex: q.topic_id ? (topicIndexMap.get(q.topic_id) ?? 0) : 0,
    questionType: q.question_type,
    bloomLevel: q.bloom_level,
    prompt: q.prompt,
    options: q.options,
    correctOptionIndex: q.correct_option_index,
    expectedAnswer: q.expected_answer,
    rubric: q.rubric,
    points: q.points,
  })),
})}`,
    {
      temperature: 0.35,
      deadline,
      telemetry: {
        teacherId: params.teacherId,
        actionType: "refine_assessment",
      },
    }
  );
  const normalized = normalizeGeneratedAssessment(raw.assessment);
  const verifiedQuestions = await verifyAndFixAssessmentQuestionsAI({
    subject: params.subject,
    questions: normalized.questions,
    deadline,
    teacherId: params.teacherId,
  });
  return {
    summaryOfChanges: raw.summaryOfChanges,
    assessment: {
      ...normalized,
      questions: verifiedQuestions,
    },
  };
}

export async function generateQuickLessonAI(params: {
  subject: string;
  educationLevel?: string | null;
  topic: string;
  durationMin: number;
  commonMistakes?: string | null;
  includeExercises: boolean;
  questionCount: number;
  teacherId?: string | null;
}) {
  const virtualTopic: TopicRecord = {
    id: "quick-topic",
    class_id: "quick-class",
    title: params.topic,
    description: params.commonMistakes?.trim()
      ? `Tema central da aula. Erros comuns a evitar: ${params.commonMistakes.trim()}`
      : `Domínio prático e conceitual de ${params.topic}.`,
    category: "core",
    bncc_code: null,
    target_bloom: "apply",
    order_index: 0,
    created_at: new Date().toISOString(),
  };

  const emptyMastery: MasteryReport = {
    classAveragePct: null,
    totalStudents: 0,
    submittedCount: 0,
    gradedCount: 0,
    topicMasteries: [
      {
        topicId: virtualTopic.id,
        title: virtualTopic.title,
        category: "core",
        bnccCode: null,
        averagePct: null,
        band: "unmeasured",
        criticalCount: 0,
        developingCount: 0,
        proficientCount: 0,
        sampleSize: 0,
        priorityScore: 50,
        recommendedEmphasis: "high",
        topMisconceptions: params.commonMistakes?.trim()
          ? [{ text: params.commonMistakes.trim().slice(0, 120), count: 1 }]
          : [],
      },
    ],
    studentProfiles: [],
  };

  const planPromise = generateStructured(
    DetailedLessonPlanSchema,
    buildQuickLessonPrompt({
      subject: params.subject,
      educationLevel: params.educationLevel,
      topic: params.topic,
      durationMin: params.durationMin,
      commonMistakes: params.commonMistakes,
    }),
    {
      temperature: 0.45,
      telemetry: {
        teacherId: params.teacherId,
        actionType: "quick_lesson",
      },
    }
  ).then(normalizeLessonPlan);

  const exercisesPromise = params.includeExercises
    ? generateTargetedAssessmentAI({
        subject: params.subject,
        educationLevel: params.educationLevel,
        assessmentType: "homework",
        titleHint: `Exercícios — ${params.topic}`,
        questionCount: params.questionCount,
        topics: [virtualTopic],
        focusTopicIndexes: [0],
        mastery: emptyMastery,
        lessonContext: `Aula avulsa rápida (${params.durationMin} min): ${params.topic}`,
        teacherId: params.teacherId,
      })
    : Promise.resolve(null);

  const [planContent, exercises] = await Promise.all([
    planPromise,
    exercisesPromise,
  ]);

  return {
    planContent,
    exercises,
  };
}

export async function regenerateSingleQuestionAI(params: {
  subject: string;
  educationLevel?: string | null;
  topicTitle?: string | null;
  topicDescription?: string | null;
  questionType: "multiple_choice" | "open_ended";
  bloomLevel: string;
  currentPrompt: string;
  instruction?: string | null;
  points?: number;
  teacherId?: string | null;
}) {
  const prompt = `Crie UMA NOVA QUESTÃO inédita para substituir a questão atual abaixo, mantendo alinhamento com a disciplina e o tópico.

Disciplina: ${params.subject}
Nível: ${params.educationLevel || "Livre / não especificado"}
Tópico: ${params.topicTitle || "Geral da disciplina"}${
    params.topicDescription ? ` — ${params.topicDescription}` : ""
  }
Tipo desejado: ${params.questionType}
Nível cognitivo desejado (targetBloom): ${params.bloomLevel}
Peso (points): ${params.points ?? 1}
topicIndex: 0

Questão atual que será substituída (NÃO repita o mesmo enunciado):
"""${params.currentPrompt}"""

${
  params.instruction?.trim()
    ? `Pedido específico do professor: "${params.instruction.trim()}"`
    : "Crie uma abordagem nova e contextualizada sobre o mesmo assunto."
}

Regras anti-erro:
- Preencha \`verificationSteps\` resolvendo a questão por completo passo a passo ANTES de definir o gabarito final, conferindo contas, sinais e unidades.
- Garanta enunciado autossuficiente (sem dados faltantes) e exemplo/cenário claro e dinâmico do cotidiano.
- Se questionType = "multiple_choice": forneça 4 alternativas realmente distintas entre si (sem equivalentes nem "Todas/Nenhuma das anteriores"), com distractorRationale explicando cada erro e correctOptionIndex (0..3) exato; expectedAnswer = null e rubric = null.
- Se questionType = "open_ended": preencha expectedAnswer e rubric completa; options = null e correctOptionIndex = null.
- Se uma imagem/diagrama didático ajudar, preencha suggestedImageQuery; senão null.`;

  const deadline = Date.now() + TOTAL_AI_BUDGET_MS;
  const raw = await generateStructured(AssessmentQuestionAISchema, prompt, {
    temperature: 0.35,
    deadline,
    telemetry: {
      teacherId: params.teacherId,
      actionType: "regenerate_question",
    },
  });
  const normalized = normalizeSingleQuestion({
    ...raw,
    questionType: params.questionType,
    points: params.points ?? raw.points,
  });
  const [verified] = await verifyAndFixAssessmentQuestionsAI({
    subject: params.subject,
    educationLevel: params.educationLevel,
    questions: [normalized],
    deadline,
    teacherId: params.teacherId,
  });
  return verified;
}
