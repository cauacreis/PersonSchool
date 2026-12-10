import { NextResponse } from "next/server";
import { z } from "zod";
import { formatFriendlyAiError, generateQuickLessonAI } from "@/lib/ai/generators";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import {
  InsufficientCreditsError,
  withCreditReservation,
} from "@/lib/credits/service";
import { isRateLimited } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { isMissingTableError } from "@/lib/supabase/schema-compat";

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

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from("quick_lessons")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ lessons: [], migrationPending: true });
    }
    return jsonError("Não foi possível carregar suas aulas salvas.", 500);
  }

  return NextResponse.json({ lessons: data || [], migrationPending: false });
}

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

    const result = await withCreditReservation({
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      actionType: "quick_lesson",
      costTenths: CREDIT_COSTS_TENTHS.quick_lesson,
      run: () =>
        generateQuickLessonAI({
          subject: cleanSubject,
          educationLevel: cleanLevel,
          topic: cleanTopic,
          durationMin: input.durationMin,
          commonMistakes: cleanMistakes,
          includeExercises: input.includeExercises,
          questionCount: input.questionCount,
          teacherId: auth.user.id,
        }),
    });

    // Save automatically to history if 0003 migration is applied
    let savedRecord = null;
    const { data: inserted, error: insertError } = await auth.supabase
      .from("quick_lessons")
      .insert({
        teacher_id: auth.user.id,
        subject: cleanSubject,
        education_level: cleanLevel,
        topic: cleanTopic,
        duration_min: input.durationMin,
        common_mistakes: cleanMistakes,
        plan_content: result.planContent,
        exercises: result.exercises,
      })
      .select("*")
      .single();

    if (!insertError && inserted) {
      savedRecord = inserted;
    } else if (insertError && !isMissingTableError(insertError)) {
      console.warn(
        "[PersonSchool] Não foi possível salvar histórico da aula avulsa:",
        insertError.message
      );
    }

    return NextResponse.json({
      id: savedRecord?.id ?? null,
      createdAt: savedRecord?.created_at ?? new Date().toISOString(),
      subject: cleanSubject,
      educationLevel: cleanLevel,
      topic: cleanTopic,
      durationMin: input.durationMin,
      commonMistakes: cleanMistakes,
      savedRecord,
      ...result,
    });
  } catch (error) {
    if (error instanceof InsufficientCreditsError) {
      return aiRouteErrorResponse(error, error.message);
    }
    return jsonError(formatFriendlyAiError(error), 500);
  }
}
