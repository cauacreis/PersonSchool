import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/http";
import { toPublicQuestions } from "@/lib/assessments/public-helpers";
import { getClientIp, isRateLimited } from "@/lib/security/rate-limit";
import { hashToken } from "@/lib/security/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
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

  const { data: assessmentData, error } = await admin
    .from("assessments")
    .select("*")
    .eq("share_code", normalizedCode)
    .maybeSingle();

  if (error || !assessmentData) {
    return jsonError("Código de avaliação não encontrado.", 404);
  }

  const assessment = assessmentData as AssessmentRecord;

  if (!assessment.is_published || assessment.status !== "open") {
    return NextResponse.json({
      closed: true,
      title: assessment.title,
      assessmentType: assessment.assessment_type,
    });
  }

  const ipHash = hashToken(ip);
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [{ data: classRow }, { data: questionsData }, { data: topicsData }, ipRecoveryRes] =
    await Promise.all([
      admin
        .from("classes")
        .select("title, subject, education_level")
        .eq("id", assessment.class_id)
        .single(),
      admin
        .from("assessment_questions")
        .select("*")
        .eq("assessment_id", assessment.id)
        .order("order_index", { ascending: true }),
      admin
        .from("topics")
        .select("id, title")
        .eq("class_id", assessment.class_id),
      admin
        .from("submissions")
        .select("id")
        .eq("assessment_id", assessment.id)
        .eq("client_ip_hash", ipHash)
        .eq("status", "in_progress")
        .gte("started_at", cutoffIso)
        .limit(2),
    ]);

  const topicMap = new Map(
    ((topicsData || []) as Pick<TopicRecord, "id" | "title">[]).map((t) => [
      t.id,
      t.title,
    ])
  );

  // Baseline Stage 1 questions only (exclude Stage 2 personalized questions belonging to specific submissions)
  const baselineQuestions = (
    (questionsData || []) as AssessmentQuestionRecord[]
  ).filter((q) => !q.target_submission_id && (q.stage ?? 1) === 1);

  const hasIpRecoverySession =
    !ipRecoveryRes.error && (ipRecoveryRes.data?.length ?? 0) === 1;

  return NextResponse.json({
    closed: false,
    hasIpRecoverySession,
    assessment: {
      id: assessment.id,
      title: assessment.title,
      instructions: assessment.instructions,
      assessmentType: assessment.assessment_type,
      allowStudentFeedback: assessment.allow_student_feedback,
      allowRetakes: Boolean(assessment.allow_retakes),
      maxAttempts: assessment.allow_retakes ? assessment.max_attempts ?? 3 : 1,
      twoStageDiagnostic: Boolean(assessment.two_stage_diagnostic),
      antiCheatEnabled: assessment.anti_cheat_enabled ?? true,
      classTitle: classRow?.title || "",
      subject: classRow?.subject || "",
      educationLevel: classRow?.education_level || null,
    },
    questions: toPublicQuestions(baselineQuestions, topicMap),
  });
}
