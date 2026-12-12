import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { recalculateAssessmentSubmissions } from "@/lib/assessments/recalculate";
import { isSafeImageUrl, normalizeSafeImageUrl } from "@/lib/security/images";
import { isMissingColumnError, omitKeys } from "@/lib/supabase/schema-compat";

const QuestionUpdateSchema = z.object({
  id: z.string().uuid().optional(),
  topicId: z.string().uuid().nullable().optional(),
  questionType: z.enum(["multiple_choice", "open_ended"]),
  bloomLevel: z
    .enum(["remember", "understand", "apply", "analyze", "evaluate", "create"])
    .default("understand"),
  prompt: z.string().trim().min(3).max(4000),
  options: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(1000),
        distractorRationale: z.string().trim().max(500).optional(),
      })
    )
    .nullable()
    .optional(),
  correctOptionIndex: z.number().int().min(0).max(5).nullable().optional(),
  expectedAnswer: z.string().trim().max(4000).nullable().optional(),
  rubric: z
    .object({
      excellent: z.string().trim().max(1000),
      partial: z.string().trim().max(1000),
      insufficient: z.string().trim().max(1000),
      commonMisconceptions: z.array(z.string().trim().max(300)).default([]),
    })
    .nullable()
    .optional(),
  imageUrl: z
    .string()
    .max(2_000_000)
    .refine((v) => isSafeImageUrl(v), "URL ou imagem inválida.")
    .nullable()
    .optional(),
  imageCaption: z.string().trim().max(240).nullable().optional(),
  manualGrading: z.boolean().optional().default(false),
  points: z.number().min(0.5).max(100).default(1),
});

const SyncQuestionsSchema = z.object({
  questions: z.array(QuestionUpdateSchema).min(1).max(50),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ assessmentId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { assessmentId } = await context.params;

  try {
    const body = await request.json();
    const parsed = SyncQuestionsSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Questões inválidas. Verifique os campos obrigatórios.", 400);
    }

    const { data: assessment } = await auth.supabase
      .from("assessments")
      .select("id")
      .eq("id", assessmentId)
      .maybeSingle();

    if (!assessment) {
      return jsonError("Avaliação não encontrada.", 404);
    }

    const { data: existingRows } = await auth.supabase
      .from("assessment_questions")
      .select("id, target_submission_id")
      .eq("assessment_id", assessmentId);

    const baselineRows = (existingRows || []).filter(
      (r) => !("target_submission_id" in r) || !r.target_submission_id
    );
    const existingIds = new Set(baselineRows.map((r) => r.id));
    const keptIds = new Set<string>();
    const saved = [];

    for (let index = 0; index < parsed.data.questions.length; index++) {
      const q = parsed.data.questions[index];
      const isMcq = q.questionType === "multiple_choice";
      const basePayload = {
        assessment_id: assessmentId,
        topic_id: q.topicId ?? null,
        order_index: index,
        question_type: q.questionType,
        bloom_level: q.bloomLevel,
        prompt: q.prompt,
        options: isMcq ? q.options ?? [] : null,
        correct_option_index: isMcq ? q.correctOptionIndex ?? 0 : null,
        expected_answer: !isMcq ? q.expectedAnswer ?? "" : null,
        rubric: !isMcq ? q.rubric ?? null : null,
        points: q.points,
      };
      const extendedPayload = {
        ...basePayload,
        image_url: normalizeSafeImageUrl(q.imageUrl),
        image_caption: q.imageCaption?.trim() || null,
        manual_grading: Boolean(q.manualGrading),
      };

      if (q.id && existingIds.has(q.id)) {
        keptIds.add(q.id);
        let { data, error } = await auth.supabase
          .from("assessment_questions")
          .update(extendedPayload)
          .eq("id", q.id)
          .eq("assessment_id", assessmentId)
          .select("*")
          .single();
        if (error && isMissingColumnError(error)) {
          const retry = await auth.supabase
            .from("assessment_questions")
            .update(
              omitKeys(extendedPayload, [
                "image_url",
                "image_caption",
                "manual_grading",
              ])
            )
            .eq("id", q.id)
            .eq("assessment_id", assessmentId)
            .select("*")
            .single();
          data = retry.data;
          error = retry.error;
        }
        if (error) return jsonError(error.message, 500);
        saved.push(data);
      } else {
        let { data, error } = await auth.supabase
          .from("assessment_questions")
          .insert(extendedPayload)
          .select("*")
          .single();
        if (error && isMissingColumnError(error)) {
          const retry = await auth.supabase
            .from("assessment_questions")
            .insert(
              omitKeys(extendedPayload, [
                "image_url",
                "image_caption",
                "manual_grading",
              ])
            )
            .select("*")
            .single();
          data = retry.data;
          error = retry.error;
        }
        if (error) return jsonError(error.message, 500);
        saved.push(data);
      }
    }

    const toDelete = [...existingIds].filter((id) => !keptIds.has(id));
    if (toDelete.length > 0) {
      await auth.supabase
        .from("assessment_questions")
        .delete()
        .eq("assessment_id", assessmentId)
        .in("id", toDelete);
    }

    const recalculation = await recalculateAssessmentSubmissions({
      supabase: auth.supabase,
      assessmentId,
    });

    return NextResponse.json({ questions: saved, recalculation });
  } catch {
    return jsonError("Erro ao salvar as questões.", 500);
  }
}
