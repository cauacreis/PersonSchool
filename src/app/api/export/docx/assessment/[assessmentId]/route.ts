import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import {
  buildAssessmentDocxBuffer,
  sanitizeDownloadFilename,
} from "@/lib/export/docx-generator";
import { loadTeacherInstitutionalHeader } from "@/lib/supabase/profile-header";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
} from "@/types/domain";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(
  request: Request,
  context: { params: Promise<{ assessmentId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { assessmentId } = await context.params;
  if (!z.string().uuid().safeParse(assessmentId).success) {
    return jsonError("Identificador de avaliação inválido.", 400);
  }

  const url = new URL(request.url);
  const mode: "student" | "teacher" =
    url.searchParams.get("mode") === "teacher" ? "teacher" : "student";

  const { data: assessmentData } = await auth.supabase
    .from("assessments")
    .select("*")
    .eq("id", assessmentId)
    .single();

  if (!assessmentData) {
    return jsonError("Avaliação não encontrada.", 404);
  }
  const assessment = assessmentData as AssessmentRecord;

  const [{ data: cls }, { data: questionsData }, institutionalHeader] =
    await Promise.all([
      auth.supabase
        .from("classes")
        .select("title, subject")
        .eq("id", assessment.class_id)
        .single(),
      auth.supabase
        .from("assessment_questions")
        .select("*")
        .eq("assessment_id", assessment.id)
        .order("order_index", { ascending: true }),
      loadTeacherInstitutionalHeader(auth.supabase, auth.user.id),
    ]);

  const questions = (
    (questionsData || []) as AssessmentQuestionRecord[]
  ).filter((q) => !q.target_submission_id);

  const buffer = await buildAssessmentDocxBuffer({
    assessment,
    classTitle: cls?.title || "Turma",
    subject: cls?.subject || "Disciplina",
    questions,
    mode,
    institutionalHeader,
  });

  const slug = sanitizeDownloadFilename(assessment.title, "avaliacao");
  const filename =
    mode === "teacher"
      ? `${slug}-professor-gabarito.docx`
      : `${slug}-aluno.docx`;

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
