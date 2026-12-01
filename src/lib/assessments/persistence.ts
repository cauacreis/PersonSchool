import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { generateShareCode } from "@/lib/security/tokens";
import type { GeneratedAssessmentSchema } from "@/lib/ai/schemas";
import type { AssessmentType, TopicRecord } from "@/types/domain";

export type GeneratedAssessmentPayload = z.infer<
  typeof GeneratedAssessmentSchema
>;

export function mapGeneratedQuestionsToRows(
  assessmentId: string,
  questions: GeneratedAssessmentPayload["questions"],
  topics: TopicRecord[]
) {
  return questions.map((q, index) => {
    const matchedTopic =
      topics[q.topicIndex] ?? topics[index % Math.max(topics.length, 1)] ?? null;
    const isMcq = q.questionType === "multiple_choice";
    return {
      assessment_id: assessmentId,
      topic_id: matchedTopic ? matchedTopic.id : null,
      order_index: index,
      question_type: q.questionType,
      bloom_level: q.bloomLevel,
      prompt: q.prompt,
      options: isMcq ? q.options : null,
      correct_option_index: isMcq ? q.correctOptionIndex : null,
      expected_answer: !isMcq ? q.expectedAnswer : null,
      rubric: !isMcq ? q.rubric : null,
      points: q.points,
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
}) {
  const shareCode = await createUniqueShareCode(params.supabase);
  const isPublished = params.isPublished ?? false;

  const { data: assessment, error: assessmentError } = await params.supabase
    .from("assessments")
    .insert({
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
    })
    .select("*")
    .single();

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

  const { data: insertedQuestions, error: qError } = await params.supabase
    .from("assessment_questions")
    .insert(questionRows)
    .select("*");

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
