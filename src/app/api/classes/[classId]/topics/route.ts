import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";

const TopicsSyncSchema = z.object({
  topics: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(1000).default(""),
        category: z.enum(["prerequisite", "core", "complementary"]),
        bnccCode: z.string().trim().max(40).nullable().optional(),
        targetBloom: z
          .enum([
            "remember",
            "understand",
            "apply",
            "analyze",
            "evaluate",
            "create",
          ])
          .default("understand"),
      })
    )
    .min(1)
    .max(40),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;

  try {
    const body = await request.json();
    const parsed = TopicsSyncSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Lista de tópicos inválida.", 400);
    }

    const { data: classExists } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("id", classId)
      .maybeSingle();

    if (!classExists) {
      return jsonError("Turma não encontrada.", 404);
    }

    const { data: existingTopics } = await auth.supabase
      .from("topics")
      .select("id")
      .eq("class_id", classId);

    const existingIds = new Set((existingTopics || []).map((t) => t.id));
    const keptIds = new Set<string>();
    const results = [];

    for (let i = 0; i < parsed.data.topics.length; i++) {
      const item = parsed.data.topics[i];
      if (item.id && existingIds.has(item.id)) {
        keptIds.add(item.id);
        const { data: updated, error } = await auth.supabase
          .from("topics")
          .update({
            title: item.title,
            description: item.description,
            category: item.category,
            bncc_code: item.bnccCode || null,
            target_bloom: item.targetBloom,
            order_index: i,
          })
          .eq("id", item.id)
          .eq("class_id", classId)
          .select("*")
          .single();
        if (error) return jsonError(error.message, 500);
        results.push(updated);
      } else {
        const { data: inserted, error } = await auth.supabase
          .from("topics")
          .insert({
            class_id: classId,
            title: item.title,
            description: item.description,
            category: item.category,
            bncc_code: item.bnccCode || null,
            target_bloom: item.targetBloom,
            order_index: i,
          })
          .select("*")
          .single();
        if (error) return jsonError(error.message, 500);
        results.push(inserted);
      }
    }

    const toDelete = [...existingIds].filter((id) => !keptIds.has(id));
    if (toDelete.length > 0) {
      await auth.supabase
        .from("topics")
        .delete()
        .eq("class_id", classId)
        .in("id", toDelete);
    }

    return NextResponse.json({ topics: results });
  } catch {
    return jsonError("Erro ao atualizar os tópicos.", 500);
  }
}
