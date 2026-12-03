import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { isMissingColumnError } from "@/lib/supabase/schema-compat";
import type {
  ClassRecord,
  LessonRecord,
  RoadmapUnitRecord,
  TopicRecord,
} from "@/types/domain";

export async function POST(
  _request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;
  if (!z.string().uuid().safeParse(classId).success) {
    return jsonError("Identificador de turma inválido.", 400);
  }

  const { data: clsData } = await auth.supabase
    .from("classes")
    .select("*")
    .eq("id", classId)
    .single();

  if (!clsData) {
    return jsonError("Turma não encontrada.", 404);
  }
  const cls = clsData as ClassRecord;

  const [{ data: topicsData }, { data: unitsData }, { data: lessonsData }] =
    await Promise.all([
      auth.supabase
        .from("topics")
        .select("*")
        .eq("class_id", classId)
        .order("order_index", { ascending: true }),
      auth.supabase
        .from("roadmap_units")
        .select("*")
        .eq("class_id", classId)
        .order("order_index", { ascending: true }),
      auth.supabase
        .from("lessons")
        .select("*")
        .eq("class_id", classId)
        .order("lesson_number", { ascending: true }),
    ]);

  const topics = (topicsData || []) as TopicRecord[];
  const units = (unitsData || []) as RoadmapUnitRecord[];
  const lessons = (lessonsData || []) as LessonRecord[];

  const newTitle = `${cls.title.slice(0, 148)} (Cópia)`;
  const baseClassPayload = {
    teacher_id: auth.user.id,
    title: newTitle,
    subject: cls.subject,
    education_level: cls.education_level,
    bncc_enabled: cls.bncc_enabled,
    syllabus_raw: cls.syllabus_raw,
    source_filename: cls.source_filename,
    total_lessons: cls.total_lessons,
    lesson_duration_min: cls.lesson_duration_min,
    status: units.length > 0 ? "roadmap_ready" : "draft",
  };
  const extendedClassPayload = {
    ...baseClassPayload,
    lessons_per_week: cls.lessons_per_week ?? 2,
    consecutive_lessons: cls.consecutive_lessons ?? 1,
  };

  let { data: newClass, error: createErr } = await auth.supabase
    .from("classes")
    .insert(extendedClassPayload)
    .select("*")
    .single();

  if (createErr && isMissingColumnError(createErr)) {
    const retry = await auth.supabase
      .from("classes")
      .insert(baseClassPayload)
      .select("*")
      .single();
    newClass = retry.data;
    createErr = retry.error;
  }

  if (createErr || !newClass) {
    return jsonError("Não foi possível duplicar a turma.", 500);
  }

  // Copy topics and keep old->new ID mapping for lessons
  const topicIdMap = new Map<string, string>();
  if (topics.length > 0) {
    const { data: insertedTopics, error: topicErr } = await auth.supabase
      .from("topics")
      .insert(
        topics.map((t, idx) => ({
          class_id: newClass.id,
          title: t.title,
          description: t.description,
          category: t.category,
          bncc_code: t.bncc_code,
          target_bloom: t.target_bloom,
          order_index: idx,
        }))
      )
      .select("*");

    if (topicErr) {
      await auth.supabase.from("classes").delete().eq("id", newClass.id);
      return jsonError("Erro ao duplicar tópicos da turma.", 500);
    }

    (insertedTopics || []).forEach((newT, idx) => {
      if (topics[idx]) {
        topicIdMap.set(topics[idx].id, newT.id);
      }
    });
  }

  // Copy units and lessons if present
  if (units.length > 0) {
    for (let uIdx = 0; uIdx < units.length; uIdx++) {
      const unit = units[uIdx];
      const { data: newUnit } = await auth.supabase
        .from("roadmap_units")
        .insert({
          class_id: newClass.id,
          title: unit.title,
          essential_question: unit.essential_question,
          enduring_understanding: unit.enduring_understanding,
          order_index: uIdx,
        })
        .select("id")
        .single();

      if (!newUnit) continue;

      const unitLessons = lessons.filter((l) => l.unit_id === unit.id);
      if (unitLessons.length > 0) {
        const rows = unitLessons.map((l) => ({
          class_id: newClass.id,
          unit_id: newUnit.id,
          lesson_number: l.lesson_number,
          title: l.title,
          lesson_type: l.lesson_type,
          emphasis: l.emphasis,
          duration_min: l.duration_min,
          diagnostic_rationale: l.diagnostic_rationale,
          topic_ids: (l.topic_ids || [])
            .map((tid) => topicIdMap.get(tid))
            .filter((id): id is string => Boolean(id)),
          status: l.status === "taught" ? "detailed" : l.status,
          plan_content: l.plan_content,
          teacher_notes: l.teacher_notes,
        }));
        await auth.supabase.from("lessons").insert(rows);
      }
    }
  }

  return NextResponse.json(
    {
      classRecord: newClass,
      copiedTopics: topics.length,
      copiedLessons: lessons.length,
    },
    { status: 201 }
  );
}
