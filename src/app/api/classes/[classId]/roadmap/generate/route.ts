import { NextResponse } from "next/server";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { generateSemesterRoadmapAI } from "@/lib/ai/generators";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import { withCreditReservation } from "@/lib/credits/service";
import { replaceClassRoadmap } from "@/lib/roadmap/persistence";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;

  try {
    const workspace = await loadClassWorkspaceData(auth.supabase, classId);
    if (!workspace) {
      return jsonError("Turma não encontrada.", 404);
    }

    if (workspace.topics.length === 0) {
      return jsonError(
        "Adicione tópicos à turma antes de gerar o roadmap.",
        400
      );
    }

    const generated = await withCreditReservation({
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      actionType: "roadmap",
      costTenths: CREDIT_COSTS_TENTHS.roadmap,
      metadata: { classId },
      run: () =>
        generateSemesterRoadmapAI({
          subject: workspace.classRecord.subject,
          educationLevel: workspace.classRecord.education_level,
          totalLessons: workspace.classRecord.total_lessons,
          lessonDurationMin: workspace.classRecord.lesson_duration_min,
          lessonsPerWeek: workspace.classRecord.lessons_per_week ?? 2,
          consecutiveLessons: workspace.classRecord.consecutive_lessons ?? 1,
          topics: workspace.topics,
          mastery: workspace.mastery,
          teacherId: auth.user.id,
        }),
    });

    const saved = await replaceClassRoadmap({
      supabase: auth.supabase,
      classId,
      roadmap: generated,
      topics: workspace.topics,
    });

    return NextResponse.json(
      {
        summaryRationale: generated.summaryRationale,
        ...saved,
      },
      { status: 201 }
    );
  } catch (error) {
    return aiRouteErrorResponse(
      error,
      "Não foi possível gerar o roadmap do semestre."
    );
  }
}
