import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";

const UnitUpdateSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(200),
  essentialQuestion: z.string().trim().max(1000).default(""),
  enduringUnderstanding: z.string().trim().max(1000).default(""),
  lessons: z.array(
    z.object({
      id: z.string().uuid().optional(),
      title: z.string().trim().min(2).max(220),
      lessonType: z.enum(["leveling", "core", "review", "assessment"]),
      emphasis: z.enum(["high", "normal", "condensed"]),
      durationMin: z.number().int().min(15).max(240),
      diagnosticRationale: z.string().trim().max(1000).default(""),
      topicIds: z.array(z.string().uuid()).default([]),
    })
  ),
});

const PatchRoadmapSchema = z.object({
  units: z.array(UnitUpdateSchema).min(1).max(20),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;

  try {
    const body = await request.json();
    const parsed = PatchRoadmapSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Estrutura do roadmap inválida.", 400);
    }

    const { data: classExists } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("id", classId)
      .maybeSingle();

    if (!classExists) {
      return jsonError("Turma não encontrada.", 404);
    }

    const { data: existingUnits } = await auth.supabase
      .from("roadmap_units")
      .select("id")
      .eq("class_id", classId);
    const { data: existingLessons } = await auth.supabase
      .from("lessons")
      .select("id")
      .eq("class_id", classId);

    const existingUnitIds = new Set((existingUnits || []).map((u) => u.id));
    const existingLessonIds = new Set((existingLessons || []).map((l) => l.id));

    const keptUnitIds = new Set<string>();
    const keptLessonIds = new Set<string>();
    let runningLessonNumber = 1;

    const finalUnits = [];
    const finalLessons = [];

    for (let uIdx = 0; uIdx < parsed.data.units.length; uIdx++) {
      const u = parsed.data.units[uIdx];
      let unitId: string;

      if (u.id && existingUnitIds.has(u.id)) {
        unitId = u.id;
        keptUnitIds.add(unitId);
        const { data: updatedUnit, error } = await auth.supabase
          .from("roadmap_units")
          .update({
            title: u.title,
            essential_question: u.essentialQuestion,
            enduring_understanding: u.enduringUnderstanding,
            order_index: uIdx,
          })
          .eq("id", unitId)
          .select("*")
          .single();
        if (error) return jsonError(error.message, 500);
        finalUnits.push(updatedUnit);
      } else {
        const { data: createdUnit, error } = await auth.supabase
          .from("roadmap_units")
          .insert({
            class_id: classId,
            title: u.title,
            essential_question: u.essentialQuestion,
            enduring_understanding: u.enduringUnderstanding,
            order_index: uIdx,
          })
          .select("*")
          .single();
        if (error || !createdUnit)
          return jsonError(error?.message || "Erro ao criar unidade.", 500);
        unitId = createdUnit.id;
        keptUnitIds.add(unitId);
        finalUnits.push(createdUnit);
      }

      for (const l of u.lessons) {
        const payload = {
          class_id: classId,
          unit_id: unitId,
          lesson_number: runningLessonNumber++,
          title: l.title,
          lesson_type: l.lessonType,
          emphasis: l.emphasis,
          duration_min: l.durationMin,
          diagnostic_rationale: l.diagnosticRationale,
          topic_ids: l.topicIds,
        };

        if (l.id && existingLessonIds.has(l.id)) {
          keptLessonIds.add(l.id);
          const { data: updatedLesson, error } = await auth.supabase
            .from("lessons")
            .update(payload)
            .eq("id", l.id)
            .select("*")
            .single();
          if (error) return jsonError(error.message, 500);
          finalLessons.push(updatedLesson);
        } else {
          const { data: createdLesson, error } = await auth.supabase
            .from("lessons")
            .insert({ ...payload, status: "planned" })
            .select("*")
            .single();
          if (error || !createdLesson)
            return jsonError(error?.message || "Erro ao criar aula.", 500);
          keptLessonIds.add(createdLesson.id);
          finalLessons.push(createdLesson);
        }
      }
    }

    const lessonsToDelete = [...existingLessonIds].filter(
      (id) => !keptLessonIds.has(id)
    );
    if (lessonsToDelete.length > 0) {
      await auth.supabase
        .from("lessons")
        .delete()
        .eq("class_id", classId)
        .in("id", lessonsToDelete);
    }

    const unitsToDelete = [...existingUnitIds].filter(
      (id) => !keptUnitIds.has(id)
    );
    if (unitsToDelete.length > 0) {
      await auth.supabase
        .from("roadmap_units")
        .delete()
        .eq("class_id", classId)
        .in("id", unitsToDelete);
    }

    return NextResponse.json({ units: finalUnits, lessons: finalLessons });
  } catch {
    return jsonError("Erro ao salvar estrutura do roadmap.", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;
  if (!z.string().uuid().safeParse(classId).success) {
    return jsonError("Identificador de turma inválido.", 400);
  }

  const { error } = await auth.supabase
    .from("roadmap_units")
    .delete()
    .eq("class_id", classId);

  if (error) {
    return jsonError("Não foi possível excluir o plano de aulas.", 500);
  }

  return NextResponse.json({ deleted: true });
}
