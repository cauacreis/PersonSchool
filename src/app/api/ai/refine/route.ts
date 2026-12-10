import { NextResponse } from "next/server";
import { z } from "zod";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import {
  refineAssessmentAI,
  refineLessonAI,
  refineRoadmapAI,
} from "@/lib/ai/generators";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { mapGeneratedQuestionsToRows } from "@/lib/assessments/persistence";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import { withCreditReservation } from "@/lib/credits/service";
import { replaceClassRoadmap } from "@/lib/roadmap/persistence";

export const maxDuration = 60;

const RefineSchema = z.object({
  classId: z.string().uuid(),
  targetType: z.enum(["diagnostic", "roadmap", "lesson", "assessment"]),
  targetId: z.string().uuid().nullable().optional(),
  instruction: z.string().trim().min(4).max(2000),
});

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = RefineSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        "Descreva o ajuste desejado com pelo menos 4 caracteres.",
        400
      );
    }

    const { classId, targetType, targetId, instruction } = parsed.data;
    const workspace = await loadClassWorkspaceData(auth.supabase, classId);
    if (!workspace) {
      return jsonError("Turma não encontrada.", 404);
    }

    if (targetType === "roadmap") {
      const currentUnits = workspace.units.map((u) => ({
        title: u.title,
        essential_question: u.essential_question,
        enduring_understanding: u.enduring_understanding,
        lessons: workspace.lessons.filter((l) => l.unit_id === u.id),
      }));

      const refined = await withCreditReservation({
        teacherId: auth.user.id,
        emailConfirmed: Boolean(auth.user.email_confirmed_at),
        actionType: "refine_roadmap",
        costTenths: CREDIT_COSTS_TENTHS.roadmap,
        metadata: { classId },
        run: () =>
          refineRoadmapAI({
            subject: workspace.classRecord.subject,
            totalLessons: workspace.classRecord.total_lessons,
            lessonDurationMin: workspace.classRecord.lesson_duration_min,
            topics: workspace.topics,
            mastery: workspace.mastery,
            currentUnits,
            instruction,
            teacherId: auth.user.id,
          }),
      });

      const saved = await replaceClassRoadmap({
        supabase: auth.supabase,
        classId,
        roadmap: refined.roadmap,
        topics: workspace.topics,
      });

      await auth.supabase.from("ai_refinements").insert({
        class_id: classId,
        target_type: "roadmap",
        target_id: null,
        instruction,
        summary: refined.summaryOfChanges,
      });

      return NextResponse.json({
        summaryOfChanges: refined.summaryOfChanges,
        ...saved,
      });
    }

    if (targetType === "lesson") {
      if (!targetId) {
        return jsonError("Selecione a aula para refinar.", 400);
      }
      const lesson = workspace.lessons.find((l) => l.id === targetId);
      if (!lesson) {
        return jsonError("Aula não encontrada.", 404);
      }

      const refined = await withCreditReservation({
        teacherId: auth.user.id,
        emailConfirmed: Boolean(auth.user.email_confirmed_at),
        actionType: "refine_lesson",
        costTenths: CREDIT_COSTS_TENTHS.lesson_package,
        metadata: { classId, lessonId: lesson.id },
        run: () =>
          refineLessonAI({
            subject: workspace.classRecord.subject,
            topics: workspace.topics,
            mastery: workspace.mastery,
            lesson,
            currentPlan: lesson.plan_content,
            instruction,
            teacherId: auth.user.id,
          }),
      });

      const { data: updatedLesson, error } = await auth.supabase
        .from("lessons")
        .update({
          title: refined.title,
          emphasis: refined.emphasis,
          duration_min: refined.durationMin,
          diagnostic_rationale: refined.diagnosticRationale,
          plan_content: refined.planContent,
          status: lesson.status === "taught" ? "taught" : "detailed",
        })
        .eq("id", lesson.id)
        .select("*")
        .single();

      if (error || !updatedLesson) {
        return jsonError("Erro ao salvar ajustes da aula.", 500);
      }

      await auth.supabase.from("ai_refinements").insert({
        class_id: classId,
        target_type: "lesson",
        target_id: lesson.id,
        instruction,
        summary: refined.summaryOfChanges,
      });

      return NextResponse.json({
        summaryOfChanges: refined.summaryOfChanges,
        lesson: updatedLesson,
      });
    }

    // diagnostic or assessment
    const assessment = targetId
      ? workspace.assessments.find((a) => a.id === targetId)
      : workspace.assessments.find((a) => a.assessment_type === "diagnostic");

    if (!assessment) {
      return jsonError("Avaliação não encontrada para ajuste.", 404);
    }

    const { count: submissionCount } = await auth.supabase
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("assessment_id", assessment.id);
    if ((submissionCount ?? 0) > 0) {
      return jsonError(
        "Esta avaliação já recebeu respostas de alunos. Para preservar o histórico e o Mapa de Lacunas, edite os enunciados manualmente ou gere uma nova avaliação.",
        409
      );
    }

    const currentQuestions = workspace.questions.filter(
      (q) => q.assessment_id === assessment.id
    );

    const refined = await withCreditReservation({
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      actionType: "refine_assessment",
      costTenths: CREDIT_COSTS_TENTHS.diagnostic_or_assessment,
      metadata: { classId, assessmentId: assessment.id },
      run: () =>
        refineAssessmentAI({
          subject: workspace.classRecord.subject,
          topics: workspace.topics,
          mastery: workspace.mastery,
          assessment,
          questions: currentQuestions,
          instruction,
          teacherId: auth.user.id,
        }),
    });

    const { data: updatedAssessment, error: updateAssessmentErr } =
      await auth.supabase
        .from("assessments")
        .update({
          title: refined.assessment.title,
          instructions: refined.assessment.instructions,
        })
        .eq("id", assessment.id)
        .select("*")
        .single();

    if (updateAssessmentErr) {
      return jsonError(updateAssessmentErr.message, 500);
    }

    await auth.supabase
      .from("assessment_questions")
      .delete()
      .eq("assessment_id", assessment.id);

    const rows = mapGeneratedQuestionsToRows(
      assessment.id,
      refined.assessment.questions,
      workspace.topics
    );

    const { data: updatedQuestions, error: insertQErr } = await auth.supabase
      .from("assessment_questions")
      .insert(rows)
      .select("*")
      .order("order_index", { ascending: true });

    if (insertQErr) {
      return jsonError(insertQErr.message, 500);
    }

    await auth.supabase.from("ai_refinements").insert({
      class_id: classId,
      target_type: targetType,
      target_id: assessment.id,
      instruction,
      summary: refined.summaryOfChanges,
    });

    return NextResponse.json({
      summaryOfChanges: refined.summaryOfChanges,
      assessment: updatedAssessment,
      questions: updatedQuestions || [],
    });
  } catch (error) {
    return aiRouteErrorResponse(
      error,
      "Não foi possível aplicar o refinamento com IA."
    );
  }
}
