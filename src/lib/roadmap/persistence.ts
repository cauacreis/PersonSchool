import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { SemesterRoadmapSchema } from "@/lib/ai/schemas";
import type { TopicRecord } from "@/types/domain";

export type RoadmapPayload = z.infer<typeof SemesterRoadmapSchema>;

export async function replaceClassRoadmap(params: {
  supabase: SupabaseClient;
  classId: string;
  roadmap: RoadmapPayload;
  topics: TopicRecord[];
}) {
  // Delete old units (cascades to planned lessons without touching assessments, whose lesson_id uses on delete set null)
  const { error: deleteError } = await params.supabase
    .from("roadmap_units")
    .delete()
    .eq("class_id", params.classId);

  if (deleteError) {
    throw new Error(deleteError.message);
  }

  const insertedUnits = [];
  const insertedLessons = [];
  let runningLessonNumber = 1;

  for (let uIdx = 0; uIdx < params.roadmap.units.length; uIdx++) {
    const unitInput = params.roadmap.units[uIdx];

    const { data: unitRow, error: unitError } = await params.supabase
      .from("roadmap_units")
      .insert({
        class_id: params.classId,
        title: unitInput.title,
        essential_question: unitInput.essentialQuestion,
        enduring_understanding: unitInput.enduringUnderstanding,
        order_index: uIdx,
      })
      .select("*")
      .single();

    if (unitError || !unitRow) {
      throw new Error(unitError?.message || "Erro ao salvar unidade do roadmap.");
    }
    insertedUnits.push(unitRow);

    const lessonRows = unitInput.lessons.map((l) => {
      const topicIds = l.topicIndexes
        .map((idx) => params.topics[idx]?.id)
        .filter((id): id is string => Boolean(id));

      return {
        class_id: params.classId,
        unit_id: unitRow.id,
        lesson_number: runningLessonNumber++,
        title: l.title,
        lesson_type: l.lessonType,
        emphasis: l.emphasis,
        duration_min: l.durationMin,
        diagnostic_rationale: l.diagnosticRationale,
        topic_ids: topicIds,
        status: "planned",
      };
    });

    if (lessonRows.length > 0) {
      const { data: createdLessons, error: lessonError } = await params.supabase
        .from("lessons")
        .insert(lessonRows)
        .select("*")
        .order("lesson_number", { ascending: true });

      if (lessonError) {
        throw new Error(lessonError.message);
      }
      insertedLessons.push(...(createdLessons || []));
    }
  }

  await params.supabase
    .from("classes")
    .update({ status: "roadmap_ready" })
    .eq("id", params.classId);

  return {
    units: insertedUnits,
    lessons: insertedLessons,
  };
}
