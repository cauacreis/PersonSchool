import { NextResponse } from "next/server";
import { z } from "zod";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { generateTargetedAssessmentAI } from "@/lib/ai/generators";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { persistGeneratedAssessment } from "@/lib/assessments/persistence";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import { withCreditReservation } from "@/lib/credits/service";

export const maxDuration = 60;

const GenerateAssessmentSchema = z.object({
  assessmentType: z.enum(["homework", "exam", "review"]),
  titleHint: z.string().trim().max(200).optional(),
  questionCount: z.number().int().min(3).max(20).default(8),
  unitId: z.string().uuid().nullable().optional(),
  lessonId: z.string().uuid().nullable().optional(),
  topicIds: z.array(z.string().uuid()).optional(),
  publishImmediately: z.boolean().default(false),
  allowRetakes: z.boolean().optional(),
  maxAttempts: z.number().int().min(1).max(5).default(3),
  antiCheatEnabled: z.boolean().default(true),
  avoidExistingQuestions: z.boolean().default(true),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;

  try {
    const body = await request.json();
    const parsed = GenerateAssessmentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Parâmetros inválidos para gerar avaliação.", 400);
    }

    const workspace = await loadClassWorkspaceData(auth.supabase, classId);
    if (!workspace) {
      return jsonError("Turma não encontrada.", 404);
    }
    if (workspace.topics.length === 0) {
      return jsonError("A turma não possui tópicos estruturados.", 400);
    }

    const topicIndexMap = new Map(workspace.topics.map((t, i) => [t.id, i]));
    const selectedTopicIds = new Set(parsed.data.topicIds || []);

    let lessonContext: string | undefined;
    if (parsed.data.lessonId) {
      const lesson = workspace.lessons.find((l) => l.id === parsed.data.lessonId);
      if (lesson) {
        lessonContext = `Aula ${lesson.lesson_number}: ${lesson.title} (${lesson.diagnostic_rationale})`;
        for (const tid of lesson.topic_ids || []) {
          selectedTopicIds.add(tid);
        }
      }
    } else if (parsed.data.unitId) {
      const unit = workspace.units.find((u) => u.id === parsed.data.unitId);
      if (unit) {
        lessonContext = `Unidade: ${unit.title} — ${unit.essential_question}`;
      }
    }

    const focusIndexes =
      selectedTopicIds.size > 0
        ? [...selectedTopicIds]
            .map((id) => topicIndexMap.get(id))
            .filter((idx): idx is number => typeof idx === "number")
        : workspace.topics.map((_, idx) => idx);

    const avoidPrompts = parsed.data.avoidExistingQuestions
      ? workspace.questions
          .filter((q) => q.stage !== 2)
          .map((q) => q.prompt)
          .slice(-12)
      : undefined;

    const generated = await withCreditReservation({
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      actionType: "targeted_assessment",
      costTenths: CREDIT_COSTS_TENTHS.diagnostic_or_assessment,
      metadata: { classId, assessmentType: parsed.data.assessmentType },
      run: () =>
        generateTargetedAssessmentAI({
          subject: workspace.classRecord.subject,
          educationLevel: workspace.classRecord.education_level,
          assessmentType: parsed.data.assessmentType,
          titleHint: parsed.data.titleHint,
          questionCount: parsed.data.questionCount,
          topics: workspace.topics,
          focusTopicIndexes: focusIndexes,
          mastery: workspace.mastery,
          lessonContext,
          avoidPrompts,
          teacherId: auth.user.id,
        }),
    });

    const saved = await persistGeneratedAssessment({
      supabase: auth.supabase,
      classId,
      assessmentType: parsed.data.assessmentType,
      generated,
      topics: workspace.topics,
      unitId: parsed.data.unitId ?? null,
      lessonId: parsed.data.lessonId ?? null,
      isPublished: parsed.data.publishImmediately,
      allowRetakes:
        parsed.data.allowRetakes ?? parsed.data.assessmentType === "homework",
      maxAttempts: parsed.data.maxAttempts,
      antiCheatEnabled: parsed.data.antiCheatEnabled,
      twoStageDiagnostic: false,
    });

    return NextResponse.json(saved, { status: 201 });
  } catch (error) {
    return aiRouteErrorResponse(error, "Não foi possível gerar a avaliação.");
  }
}
