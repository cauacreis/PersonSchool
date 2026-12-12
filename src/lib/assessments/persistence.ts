import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { generateShareCode } from "@/lib/security/tokens";
import { isMissingColumnError, omitKeys } from "@/lib/supabase/schema-compat";
import type { GeneratedAssessmentSchema } from "@/lib/ai/schemas";
import type { AssessmentType, TopicRecord } from "@/types/domain";

export type GeneratedAssessmentPayload = z.infer<
  typeof GeneratedAssessmentSchema
>;

export function mapGeneratedQuestionsToRows(
  assessmentId: string,
  questions: GeneratedAssessmentPayload["questions"],
  topics: TopicRecord[],
  options?: {
    stage?: 1 | 2;
    targetSubmissionId?: string | null;
    startOrderIndex?: number;
  }
) {
  const startOrder = options?.startOrderIndex ?? 0;
  return questions.map((q, index) => {
    const matchedTopic =
      topics[q.topicIndex] ?? topics[index % Math.max(topics.length, 1)] ?? null;
    const isMcq = q.questionType === "multiple_choice";
    return {
      assessment_id: assessmentId,
      topic_id: matchedTopic ? matchedTopic.id : null,
      order_index: startOrder + index,
      question_type: q.questionType,
      bloom_level: q.bloomLevel,
      prompt: q.prompt,
      options: isMcq ? q.options : null,
      correct_option_index: isMcq ? q.correctOptionIndex : null,
      expected_answer: !isMcq ? q.expectedAnswer : null,
      rubric: !isMcq ? q.rubric : null,
      points: q.points,
      image_url: null,
      image_caption: q.suggestedImageQuery ? `Sugestão de imagem: ${q.suggestedImageQuery}` : null,
      manual_grading: false,
      stage: options?.stage ?? 1,
      target_submission_id: options?.targetSubmissionId ?? null,
    };
  });
}

export async function createUniqueShareCode(
  supabase: SupabaseClient
): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateShareCode(8);
    const { data } = await supabase
      .from("assessments")
      .select("id")
      .eq("share_code", code)
      .maybeSingle();
    if (!data) return code;
  }
  return generateShareCode(10);
}

export async function persistGeneratedAssessment(params: {
  supabase: SupabaseClient;
  classId: string;
  assessmentType: AssessmentType;
  generated: GeneratedAssessmentPayload;
  topics: TopicRecord[];
  unitId?: string | null;
  lessonId?: string | null;
  isPublished?: boolean;
  allowRetakes?: boolean;
  maxAttempts?: number;
  twoStageDiagnostic?: boolean;
  antiCheatEnabled?: boolean;
}) {
  const shareCode = await createUniqueShareCode(params.supabase);
  const isPublished = params.isPublished ?? false;

  const basePayload = {
    class_id: params.classId,
    unit_id: params.unitId ?? null,
    lesson_id: params.lessonId ?? null,
    title: params.generated.title,
    instructions: params.generated.instructions,
    assessment_type: params.assessmentType,
    share_code: shareCode,
    is_published: isPublished,
    status: isPublished ? "open" : "draft",
    allow_student_feedback: params.assessmentType !== "exam",
  };

  const extendedPayload = {
    ...basePayload,
    allow_retakes:
      params.allowRetakes ?? params.assessmentType === "homework",
    max_attempts: params.maxAttempts ?? 3,
    two_stage_diagnostic:
      params.twoStageDiagnostic ?? params.assessmentType === "diagnostic",
    anti_cheat_enabled: params.antiCheatEnabled ?? true,
  };

  let { data: assessment, error: assessmentError } = await params.supabase
    .from("assessments")
    .insert(extendedPayload)
    .select("*")
    .single();

  if (assessmentError && isMissingColumnError(assessmentError)) {
    const retry = await params.supabase
      .from("assessments")
      .insert(basePayload)
      .select("*")
      .single();
    assessment = retry.data;
    assessmentError = retry.error;
  }

  if (assessmentError || !assessment) {
    throw new Error(
      assessmentError?.message || "Não foi possível salvar a avaliação."
    );
  }

  const questionRows = mapGeneratedQuestionsToRows(
    assessment.id,
    params.generated.questions,
    params.topics
  );

  let { data: insertedQuestions, error: qError } = await params.supabase
    .from("assessment_questions")
    .insert(questionRows)
    .select("*");

  if (qError && isMissingColumnError(qError)) {
    const compatRows = questionRows.map((r) =>
      omitKeys(r, [
        "image_url",
        "image_caption",
        "manual_grading",
        "stage",
        "target_submission_id",
      ])
    );
    const retry = await params.supabase
      .from("assessment_questions")
      .insert(compatRows)
      .select("*");
    insertedQuestions = retry.data;
    qError = retry.error;
  }

  if (qError) {
    throw new Error(
      qError.message || "Não foi possível salvar as questões da avaliação."
    );
  }

  return {
    assessment,
    questions: insertedQuestions || [],
  };
}
