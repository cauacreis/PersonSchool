import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import {
  buildLessonDocxBuffer,
  sanitizeDownloadFilename,
} from "@/lib/export/docx-generator";
import { DetailedLessonPlanSchema, GeneratedAssessmentSchema } from "@/lib/ai/schemas";
import { isRateLimited } from "@/lib/security/rate-limit";
import { loadTeacherInstitutionalHeader } from "@/lib/supabase/profile-header";
import type { AssessmentQuestionRecord } from "@/types/domain";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const QuickLessonDocxSchema = z.object({
  subject: z.string().trim().min(1).max(120),
  educationLevel: z.string().trim().max(120).nullable().optional(),
  title: z.string().trim().min(1).max(220),
  durationMin: z.number().int().min(15).max(240),
  commonMistakes: z.string().trim().max(2000).optional(),
  mode: z.enum(["student", "teacher"]).default("teacher"),
  planContent: DetailedLessonPlanSchema,
  exercises: GeneratedAssessmentSchema.nullable().optional(),
});

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  if (isRateLimited(`quick-docx:${auth.user.id}`, 30, 60_000)) {
    return jsonError("Muitas exportações seguidas. Aguarde um instante.", 429);
  }

  try {
    const body = await request.json();
    const parsed = QuickLessonDocxSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Dados inválidos para gerar o arquivo Word.", 400);
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    const linkedQuestions: AssessmentQuestionRecord[] = (
      d.exercises?.questions || []
    ).map((q, idx) => ({
      id: `quick-q-${idx}`,
      assessment_id: "quick",
      topic_id: null,
      order_index: idx,
      question_type: q.questionType,
      bloom_level: q.bloomLevel,
      prompt: q.prompt,
      options: q.options,
      correct_option_index: q.correctOptionIndex,
      expected_answer: q.expectedAnswer,
      rubric: q.rubric,
      points: q.points,
      created_at: now,
    }));

    const institutionalHeader = await loadTeacherInstitutionalHeader(
      auth.supabase,
      auth.user.id
    );

    const buffer = await buildLessonDocxBuffer({
      subject: d.subject,
      classTitle: d.educationLevel || "Aula Avulsa Rápida",
      unitTitle: "Plano Avulso",
      institutionalHeader,
      lesson: {
        lesson_number: 1,
        title: d.title,
        lesson_type: "core",
        emphasis: "normal",
        duration_min: d.durationMin,
        diagnostic_rationale: d.commonMistakes?.trim()
          ? `Foco em prevenir erros comuns: ${d.commonMistakes.trim()}`
          : "Aula gerada sob demanda no modo rápido.",
        plan_content: d.planContent,
        teacher_notes: "",
      },
      linkedQuestions,
      mode: d.mode,
    });

    const slug = sanitizeDownloadFilename(`aula-${d.title}`, "aula-rapida");
    const filename =
      d.mode === "student" ? `${slug}-aluno.docx` : `${slug}-professor.docx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": DOCX_MIME,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return jsonError("Não foi possível gerar o arquivo Word (.docx).", 500);
  }
}
