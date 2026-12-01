import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { getClientIp, isRateLimited } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";
import type {
  AssessmentQuestionRecord,
  PublicQuestionPayload,
  TopicRecord,
} from "@/types/domain";

export async function GET(
  request: Request,
  context: { params: Promise<{ shareCode: string }> }
) {
  const ip = getClientIp(request);
  if (isRateLimited(`pub-get:${ip}`, 60, 60_000)) {
    return jsonError("Muitas requisições. Aguarde um instante.", 429);
  }

  if (!hasSupabaseAdminEnv()) {
    return jsonError(
      "Servidor ainda sem configuração completa do Supabase.",
      503
    );
  }

  const { shareCode } = await context.params;
  const normalizedCode = shareCode.trim().toUpperCase();
  const admin = createAdminClient();

  const { data: assessment, error } = await admin
    .from("assessments")
    .select("id, class_id, title, instructions, assessment_type, is_published, status, allow_student_feedback")
    .eq("share_code", normalizedCode)
    .maybeSingle();

  if (error || !assessment) {
    return jsonError("Código de avaliação não encontrado.", 404);
  }

  if (!assessment.is_published || assessment.status !== "open") {
    return NextResponse.json({
      closed: true,
      title: assessment.title,
      assessmentType: assessment.assessment_type,
    });
  }

  const [{ data: classRow }, { data: questionsData }, { data: topicsData }] =
    await Promise.all([
      admin
        .from("classes")
        .select("title, subject, education_level")
        .eq("id", assessment.class_id)
        .single(),
      admin
        .from("assessment_questions")
        .select("id, topic_id, order_index, question_type, prompt, options, points")
        .eq("assessment_id", assessment.id)
        .order("order_index", { ascending: true }),
      admin
        .from("topics")
        .select("id, title")
        .eq("class_id", assessment.class_id),
    ]);

  const topicMap = new Map(
    ((topicsData || []) as Pick<TopicRecord, "id" | "title">[]).map((t) => [
      t.id,
      t.title,
    ])
  );

  // Strip all answer keys, distractor rationales, and rubrics
  const publicQuestions: PublicQuestionPayload[] = (
    (questionsData || []) as Pick<
      AssessmentQuestionRecord,
      | "id"
      | "topic_id"
      | "order_index"
      | "question_type"
      | "prompt"
      | "options"
      | "points"
    >[]
  ).map((q) => ({
    id: q.id,
    orderIndex: q.order_index,
    questionType: q.question_type,
    prompt: q.prompt,
    options:
      q.question_type === "multiple_choice" && Array.isArray(q.options)
        ? q.options.map((opt) => ({ label: opt.label }))
        : null,
    points: Number(q.points),
    topicTitle: q.topic_id ? topicMap.get(q.topic_id) || null : null,
  }));

  return NextResponse.json({
    closed: false,
    assessment: {
      id: assessment.id,
      title: assessment.title,
      instructions: assessment.instructions,
      assessmentType: assessment.assessment_type,
      allowStudentFeedback: assessment.allow_student_feedback,
      classTitle: classRow?.title || "",
      subject: classRow?.subject || "",
      educationLevel: classRow?.education_level || null,
    },
    questions: publicQuestions,
  });
}
