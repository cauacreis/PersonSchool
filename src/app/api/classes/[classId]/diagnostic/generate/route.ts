import { NextResponse } from "next/server";
import { z } from "zod";
import { generateDiagnosticAssessmentAI } from "@/lib/ai/generators";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { persistGeneratedAssessment } from "@/lib/assessments/persistence";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import { withCreditReservation } from "@/lib/credits/service";
import type { TopicRecord } from "@/types/domain";

export const maxDuration = 60;

const GenerateDiagnosticSchema = z.object({
  questionCount: z.number().int().min(4).max(20).default(10),
  publishImmediately: z.boolean().default(false),
  twoStageDiagnostic: z.boolean().default(true),
  antiCheatEnabled: z.boolean().default(true),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = GenerateDiagnosticSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Parâmetros inválidos para gerar diagnóstico.", 400);
    }

    const { data: classRecord } = await auth.supabase
      .from("classes")
      .select("*")
      .eq("id", classId)
      .single();

    if (!classRecord) {
      return jsonError("Turma não encontrada.", 404);
    }

    const { data: topicsData } = await auth.supabase
      .from("topics")
      .select("*")
      .eq("class_id", classId)
      .order("order_index", { ascending: true });

    const topics = (topicsData || []) as TopicRecord[];
    if (topics.length === 0) {
      return jsonError(
        "Cadastre ao menos um tópico antes de gerar o diagnóstico.",
        400
      );
    }

    const generated = await withCreditReservation({
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      actionType: "diagnostic",
      costTenths: CREDIT_COSTS_TENTHS.diagnostic_or_assessment,
      metadata: { classId },
      run: () =>
        generateDiagnosticAssessmentAI({
          subject: classRecord.subject,
          educationLevel: classRecord.education_level,
          topics,
          questionCount: parsed.data.questionCount,
          teacherId: auth.user.id,
        }),
    });

    const saved = await persistGeneratedAssessment({
      supabase: auth.supabase,
      classId,
      assessmentType: "diagnostic",
      generated,
      topics,
      isPublished: parsed.data.publishImmediately,
      twoStageDiagnostic: parsed.data.twoStageDiagnostic,
      antiCheatEnabled: parsed.data.antiCheatEnabled,
      allowRetakes: false,
    });

    if (parsed.data.publishImmediately) {
      await auth.supabase
        .from("classes")
        .update({ status: "diagnostic_open" })
        .eq("id", classId);
    }

    return NextResponse.json(saved, { status: 201 });
  } catch (error) {
    return aiRouteErrorResponse(error, "Não foi possível gerar o diagnóstico.");
  }
}
