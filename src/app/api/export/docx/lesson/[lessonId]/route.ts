import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import {
  buildLessonDocxBuffer,
  sanitizeDownloadFilename,
} from "@/lib/export/docx-generator";
import { loadTeacherInstitutionalHeader } from "@/lib/supabase/profile-header";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  LessonRecord,
} from "@/types/domain";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(
  request: Request,
  context: { params: Promise<{ lessonId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { lessonId } = await context.params;
  if (!z.string().uuid().safeParse(lessonId).success) {
    return jsonError("Identificador de aula inválido.", 400);
  }

  const url = new URL(request.url);
  const mode: "student" | "teacher" =
    url.searchParams.get("mode") === "student" ? "student" : "teacher";

  const { data: lessonData } = await auth.supabase
    .from("lessons")
    .select("*")
    .eq("id", lessonId)
    .single();

  if (!lessonData) {
    return jsonError("Aula não encontrada.", 404);
  }
  const lesson = lessonData as LessonRecord;

  const [{ data: cls }, { data: unit }, { data: linkedAssessmentsData }, institutionalHeader] =
    await Promise.all([
      auth.supabase
        .from("classes")
        .select("title, subject")
        .eq("id", lesson.class_id)
        .single(),
      auth.supabase
        .from("roadmap_units")
        .select("title")
        .eq("id", lesson.unit_id)
        .single(),
      auth.supabase
        .from("assessments")
        .select("*")
        .eq("lesson_id", lesson.id)
        .order("created_at", { ascending: true }),
      loadTeacherInstitutionalHeader(auth.supabase, auth.user.id),
    ]);

  const linkedAssessments = (linkedAssessmentsData || []) as AssessmentRecord[];
  let linkedQuestions: AssessmentQuestionRecord[] = [];
  if (linkedAssessments.length > 0) {
    const { data: qData } = await auth.supabase
      .from("assessment_questions")
      .select("*")
      .in(
        "assessment_id",
        linkedAssessments.map((a) => a.id)
      )
      .order("order_index", { ascending: true });
    linkedQuestions = (
      (qData || []) as AssessmentQuestionRecord[]
    ).filter((q) => !q.target_submission_id);
  }

  const buffer = await buildLessonDocxBuffer({
    subject: cls?.subject || "Disciplina",
    classTitle: cls?.title || undefined,
    unitTitle: unit?.title || undefined,
    institutionalHeader,
    lesson,
    linkedQuestions,
    mode,
  });

  const slug = sanitizeDownloadFilename(
    `aula-${lesson.lesson_number}-${lesson.title}`,
    `aula-${lesson.lesson_number}`
  );
  const filename =
    mode === "student" ? `${slug}-aluno.docx` : `${slug}-professor.docx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": DOCX_MIME,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
