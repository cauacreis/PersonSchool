import { generateText, Output } from "ai";
import type { z } from "zod";
import { getGeminiModelCandidates } from "./client";
import {
  buildDiagnosticPrompt,
  buildExtractTopicsPrompt,
  buildGradingBatchPrompt,
  buildLessonPackagePrompt,
  buildRoadmapPrompt,
  buildTargetedAssessmentPrompt,
  formatMasteryForPrompt,
  formatTopicsForPrompt,
  PEDAGOGICAL_SYSTEM_PROMPT,
} from "./prompts";
import {
  DetailedLessonPlanSchema,
  ExtractedTopicsSchema,
  GeneratedAssessmentSchema,
  normalizeGeneratedAssessment,
  normalizeLessonPlan,
  normalizeSemesterRoadmap,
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

function isTransientModelError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const statusCode = (error as { statusCode?: unknown }).statusCode;
  if (
    typeof statusCode === "number" &&
    [404, 429, 500, 502, 503, 504].includes(statusCode)
  ) {
    return true;
  }

  const name = (error as { name?: unknown }).name;
  const message =
    error instanceof Error
      ? error.message
      : String((error as { message?: unknown }).message || "");
  const combined = `${String(name || "")} ${message}`.toLowerCase();

  return (
    combined.includes("unavailable") ||
    combined.includes("high demand") ||
    combined.includes("no longer available") ||
    combined.includes("overloaded") ||
    combined.includes("rate limit") ||
    combined.includes("timeout") ||
    combined.includes("aborted") ||
    combined.includes("503") ||
    combined.includes("429")
  );
}

async function generateStructured<SCHEMA extends z.ZodTypeAny>(
  schema: SCHEMA,
  prompt: string
): Promise<z.infer<SCHEMA>> {
  const candidates = getGeminiModelCandidates();
  let lastError: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const { output } = await generateText({
        model: candidate.model,
        system: PEDAGOGICAL_SYSTEM_PROMPT,
        output: Output.object({ schema }),
        prompt,
        providerOptions: {
          google: {
            thinkingConfig: {
              thinkingLevel: "low",
            },
          },
        },
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(22_000),
      });
      return output as z.infer<SCHEMA>;
    } catch (error) {
      lastError = error;
      const hasNext = i < candidates.length - 1;
      if (hasNext && isTransientModelError(error)) {
        const reason =
          error instanceof Error ? error.message.slice(0, 120) : "transient";
        console.warn(
          `[PersonSchool AI] Model ${candidate.id} unavailable (${reason}); falling back to ${candidates[i + 1].id}.`
        );
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Nenhum modelo Gemini disponível respondeu no momento.");
}

export async function extractCurriculumTopicsAI(params: {
  subject: string;
  educationLevel?: string | null;
  bnccEnabled: boolean;
  totalLessons: number;
  syllabusText: string;
}) {
  const result = await generateStructured(
    ExtractedTopicsSchema,
    buildExtractTopicsPrompt(params)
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
}) {
  const raw = await generateStructured(
    GeneratedAssessmentSchema,
    buildDiagnosticPrompt({
      ...params,
      questionCount: params.questionCount ?? 10,
    })
  );
  return normalizeGeneratedAssessment(raw);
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
}) {
  if (params.items.length === 0) {
    return { results: [] };
  }

  const raw = await generateStructured(
    OpenEndedGradingBatchSchema,
    buildGradingBatchPrompt(params)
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
  topics: TopicRecord[];
  mastery: MasteryReport;
}) {
  const raw = await generateStructured(
    SemesterRoadmapSchema,
    buildRoadmapPrompt(params)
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
}) {
  const raw = await generateStructured(
    GeneratedAssessmentSchema,
    buildTargetedAssessmentPrompt(params)
  );
  return normalizeGeneratedAssessment(raw);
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
    buildLessonPackagePrompt(params)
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
)}`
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
})}`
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
}) {
  const topicIndexMap = new Map(params.topics.map((t, i) => [t.id, i]));
  const raw = await generateStructured(
    RefinedAssessmentSchema,
    `Aplique a modificação solicitada pelo professor à avaliação abaixo. Preserve o vínculo com os topicIndex corretos.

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
})}`
  );
  return {
    summaryOfChanges: raw.summaryOfChanges,
    assessment: normalizeGeneratedAssessment(raw.assessment),
  };
}
