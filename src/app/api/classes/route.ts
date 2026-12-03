import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { isMissingColumnError } from "@/lib/supabase/schema-compat";

const TopicInputSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).default(""),
  category: z.enum(["prerequisite", "core", "complementary"]),
  bnccCode: z.string().trim().max(40).nullable().optional(),
  targetBloom: z
    .enum(["remember", "understand", "apply", "analyze", "evaluate", "create"])
    .default("understand"),
});

const CreateClassSchema = z.object({
  title: z.string().trim().min(2).max(160),
  subject: z.string().trim().min(2).max(120),
  educationLevel: z.string().trim().max(120).nullable().optional(),
  bnccEnabled: z.boolean().default(false),
  syllabusRaw: z.string().max(60000).default(""),
  sourceFilename: z.string().max(255).nullable().optional(),
  totalLessons: z.number().int().min(1).max(120).default(16),
  lessonDurationMin: z.number().int().min(15).max(240).default(50),
  lessonsPerWeek: z.number().int().min(1).max(20).default(2),
  consecutiveLessons: z.number().int().min(1).max(6).default(1),
  topics: z.array(TopicInputSchema).min(1).max(40),
});

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { data: classes, error } = await auth.supabase
    .from("classes")
    .select("*")
    .order("updated_at", { ascending: false });

  if (error) {
    return jsonError("Não foi possível carregar suas turmas.", 500);
  }

  return NextResponse.json({ classes: classes || [] });
}

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = CreateClassSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        "Dados da turma inválidos. Confira título, disciplina, carga horária e tópicos.",
        400
      );
    }

    const input = parsed.data;

    const baseClassRow = {
      teacher_id: auth.user.id,
      title: input.title,
      subject: input.subject,
      education_level: input.educationLevel || null,
      bncc_enabled: input.bnccEnabled,
      syllabus_raw: sanitizePlainText(input.syllabusRaw, 60000),
      source_filename: input.sourceFilename || null,
      total_lessons: input.totalLessons,
      lesson_duration_min: input.lessonDurationMin,
      status: "draft",
    };

    let { data: createdClass, error: classError } = await auth.supabase
      .from("classes")
      .insert({
        ...baseClassRow,
        lessons_per_week: input.lessonsPerWeek,
        consecutive_lessons: input.consecutiveLessons,
      })
      .select("*")
      .single();

    if (classError && isMissingColumnError(classError)) {
      const retry = await auth.supabase
        .from("classes")
        .insert(baseClassRow)
        .select("*")
        .single();
      createdClass = retry.data;
      classError = retry.error;
    }

    if (classError || !createdClass) {
      return jsonError(
        classError?.message || "Erro ao salvar a turma no banco de dados.",
        500
      );
    }

    const topicRows = input.topics.map((t, index) => ({
      class_id: createdClass.id,
      title: t.title,
      description: t.description,
      category: t.category,
      bncc_code: t.bnccCode || null,
      target_bloom: t.targetBloom,
      order_index: index,
    }));

    const { data: createdTopics, error: topicsError } = await auth.supabase
      .from("topics")
      .insert(topicRows)
      .select("*")
      .order("order_index", { ascending: true });

    if (topicsError) {
      await auth.supabase.from("classes").delete().eq("id", createdClass.id);
      return jsonError(
        topicsError.message || "Erro ao salvar os tópicos da turma.",
        500
      );
    }

    return NextResponse.json(
      {
        classRecord: createdClass,
        topics: createdTopics || [],
      },
      { status: 201 }
    );
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Erro ao criar turma.";
    return jsonError(msg, 500);
  }
}
