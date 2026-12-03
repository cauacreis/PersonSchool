import { NextResponse } from "next/server";
import { z } from "zod";
import { formatFriendlyAiError, generateQuickLessonAI } from "@/lib/ai/generators";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { isRateLimited } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

export const maxDuration = 60;

const QuickLessonSchema = z.object({
  subject: z.string().trim().min(2).max(120),
  educationLevel: z.string().trim().max(120).nullable().optional(),
  topic: z.string().trim().min(3).max(220),
  durationMin: z.number().int().min(15).max(240).default(50),
  commonMistakes: z.string().max(2000).optional().nullable(),
  includeExercises: z.boolean().default(true),
  questionCount: z.number().int().min(3).max(10).default(4),
});

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  if (isRateLimited(`quick-lesson:${auth.user.id}`, 12, 60_000)) {
    return jsonError(
      "Muitas gerações seguidas. Aguarde um minuto e tente novamente.",
      429
    );
  }

  try {
    const body = await request.json();
    const parsed = QuickLessonSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        "Preencha disciplina, tema da aula (mínimo 3 caracteres) e duração válida.",
        400
      );
    }

    const input = parsed.data;
    const cleanSubject = sanitizePlainText(input.subject, 120);
    const cleanTopic = sanitizePlainText(input.topic, 220);
    const cleanLevel = input.educationLevel
      ? sanitizePlainText(input.educationLevel, 120)
      : null;
    const cleanMistakes = input.commonMistakes
      ? sanitizePlainText(input.commonMistakes, 2000)
      : null;

    const result = await generateQuickLessonAI({
      subject: cleanSubject,
      educationLevel: cleanLevel,
      topic: cleanTopic,
      durationMin: input.durationMin,
      commonMistakes: cleanMistakes,
      includeExercises: input.includeExercises,
      questionCount: input.questionCount,
    });

    return NextResponse.json({
      subject: cleanSubject,
      educationLevel: cleanLevel,
      topic: cleanTopic,
      durationMin: input.durationMin,
      commonMistakes: cleanMistakes,
      ...result,
    });
  } catch (error) {
    return jsonError(formatFriendlyAiError(error), 500);
  }
}
