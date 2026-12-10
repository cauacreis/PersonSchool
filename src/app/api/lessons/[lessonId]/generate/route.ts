import { NextResponse } from "next/server";
import { z } from "zod";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { generateLessonPackageAI } from "@/lib/ai/generators";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { persistGeneratedAssessment } from "@/lib/assessments/persistence";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import { withCreditReservation } from "@/lib/credits/service";

export const maxDuration = 60;

const GenerateLessonSchema = z.object({
  includeAssessment: z.boolean().default(true),
  publishAssessment: z.boolean().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ lessonId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { lessonId } = await context.params;

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = GenerateLessonSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Parâmetros inválidos para gerar aula.", 400);
    }

    const { data: lessonRow, error: lessonError } = await auth.supabase
      .from("lessons")
      .select("*")
      .eq("id", lessonId)
      .single();

    if (lessonError || !lessonRow) {
      return jsonError("Aula não encontrada.", 404);
    }

    const workspace = await loadClassWorkspaceData(
      auth.supabase,
      lessonRow.class_id
    );
    if (!workspace) {
      return jsonError("Turma não encontrada.", 404);
    }

    const unit = workspace.units.find((u) => u.id === lessonRow.unit_id);
    const previousLessons = workspace.lessons
      .filter((l) => l.lesson_number < lessonRow.lesson_number)
      .slice(-3)
      .map((l) => `Aula ${l.lesson_number}: ${l.title} (${l.lesson_type})`)
      .join("\n");

    const pkg = await withCreditReservation({
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      actionType: "lesson_package",
      costTenths: CREDIT_COSTS_TENTHS.lesson_package,
      metadata: { lessonId },
      run: () =>
        generateLessonPackageAI({
          subject: workspace.classRecord.subject,
          educationLevel: workspace.classRecord.education_level,
          lesson: lessonRow,
          unitTitle: unit?.title || "Unidade",
          essentialQuestion: unit?.essential_question || "",
          topics: workspace.topics,
          mastery: workspace.mastery,
          previousLessonsSummary: previousLessons,
          includeAssessment: parsed.data.includeAssessment,
          teacherId: auth.user.id,
        }),
    });

    const { data: updatedLesson, error: updateError } = await auth.supabase
      .from("lessons")
      .update({
        plan_content: pkg.planContent,
        status: lessonRow.status === "taught" ? "taught" : "detailed",
      })
      .eq("id", lessonId)
      .select("*")
      .single();

    if (updateError || !updatedLesson) {
      return jsonError("Erro ao salvar plano de aula gerado.", 500);
    }

    let createdAssessment = null;
    if (parsed.data.includeAssessment && pkg.linkedHomework) {
      const saved = await persistGeneratedAssessment({
        supabase: auth.supabase,
        classId: lessonRow.class_id,
        assessmentType:
          lessonRow.lesson_type === "review"
            ? "review"
            : lessonRow.lesson_type === "assessment"
              ? "exam"
              : "homework",
        generated: pkg.linkedHomework,
        topics: workspace.topics,
        unitId: lessonRow.unit_id,
        lessonId: lessonRow.id,
        isPublished: parsed.data.publishAssessment,
      });
      createdAssessment = saved;
    }

    return NextResponse.json({
      lesson: updatedLesson,
      createdAssessment,
    });
  } catch (error) {
    return aiRouteErrorResponse(
      error,
      "Não foi possível gerar o plano de aula."
    );
  }
}
