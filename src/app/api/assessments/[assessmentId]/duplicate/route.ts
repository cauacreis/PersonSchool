import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { createUniqueShareCode } from "@/lib/assessments/persistence";
import { isMissingColumnError, omitKeys } from "@/lib/supabase/schema-compat";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
} from "@/types/domain";

export async function POST(
  _request: Request,
  context: { params: Promise<{ assessmentId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { assessmentId } = await context.params;
  if (!z.string().uuid().safeParse(assessmentId).success) {
    return jsonError("Identificador de avaliação inválido.", 400);
  }

  const { data: sourceData } = await auth.supabase
    .from("assessments")
    .select("*")
    .eq("id", assessmentId)
    .single();

  if (!sourceData) {
    return jsonError("Avaliação não encontrada.", 404);
  }
  const source = sourceData as AssessmentRecord;

  const { data: questionsData } = await auth.supabase
    .from("assessment_questions")
    .select("*")
    .eq("assessment_id", assessmentId)
    .order("order_index", { ascending: true });

  const baselineQuestions = (
    (questionsData || []) as AssessmentQuestionRecord[]
  ).filter((q) => !q.target_submission_id);

  const newShareCode = await createUniqueShareCode(auth.supabase);
  const copyType =
    source.assessment_type === "diagnostic" ? "homework" : source.assessment_type;

  const baseInsert = {
    class_id: source.class_id,
    unit_id: source.unit_id,
    lesson_id: source.lesson_id,
    title: `${source.title.slice(0, 200)} (Cópia)`,
    instructions: source.instructions,
    assessment_type: copyType,
    share_code: newShareCode,
    is_published: false,
    allow_student_feedback: source.allow_student_feedback,
    status: "draft" as const,
  };
  const extendedInsert = {
    ...baseInsert,
    allow_retakes: Boolean(source.allow_retakes),
    max_attempts: source.max_attempts ?? 3,
    two_stage_diagnostic: false,
    anti_cheat_enabled: source.anti_cheat_enabled ?? true,
  };

  let { data: createdAssessment, error: createErr } = await auth.supabase
    .from("assessments")
    .insert(extendedInsert)
    .select("*")
    .single();

  if (createErr && isMissingColumnError(createErr)) {
    const retry = await auth.supabase
      .from("assessments")
      .insert(baseInsert)
      .select("*")
      .single();
    createdAssessment = retry.data;
    createErr = retry.error;
  }

  if (createErr || !createdAssessment) {
    return jsonError("Não foi possível duplicar a avaliação.", 500);
  }

  let copiedQuestions: AssessmentQuestionRecord[] = [];
  if (baselineQuestions.length > 0) {
    const qRows = baselineQuestions.map((q, idx) => ({
      assessment_id: createdAssessment.id,
      topic_id: q.topic_id,
      order_index: idx,
      question_type: q.question_type,
      bloom_level: q.bloom_level,
      prompt: q.prompt,
      options: q.options,
      correct_option_index: q.correct_option_index,
      expected_answer: q.expected_answer,
      rubric: q.rubric,
      points: q.points,
      image_url: q.image_url ?? null,
      image_caption: q.image_caption ?? null,
      stage: 1,
      target_submission_id: null,
    }));

    let { data: insertedQ, error: qErr } = await auth.supabase
      .from("assessment_questions")
      .insert(qRows)
      .select("*")
      .order("order_index", { ascending: true });

    if (qErr && isMissingColumnError(qErr)) {
      const compatQ = qRows.map((r) =>
        omitKeys(r, [
          "image_url",
          "image_caption",
          "stage",
          "target_submission_id",
        ])
      );
      const retry = await auth.supabase
        .from("assessment_questions")
        .insert(compatQ)
        .select("*")
        .order("order_index", { ascending: true });
      insertedQ = retry.data;
      qErr = retry.error;
    }

    if (qErr) {
      return jsonError("Erro ao copiar questões da avaliação.", 500);
    }
    copiedQuestions = (insertedQ || []) as AssessmentQuestionRecord[];
  }

  return NextResponse.json(
    {
      assessment: createdAssessment,
      questions: copiedQuestions,
    },
    { status: 201 }
  );
}
