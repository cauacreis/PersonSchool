import { NextResponse } from "next/server";
import { z } from "zod";
import { formatFriendlyAiError, regenerateSingleQuestionAI } from "@/lib/ai/generators";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import {
  InsufficientCreditsError,
  withCreditReservation,
} from "@/lib/credits/service";
import { isRateLimited } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";

export const maxDuration = 60;

const RegenerateQuestionSchema = z.object({
  subject: z.string().trim().min(2).max(120),
  educationLevel: z.string().trim().max(120).nullable().optional(),
  topicTitle: z.string().trim().max(220).nullable().optional(),
  topicDescription: z.string().trim().max(1000).nullable().optional(),
  questionType: z.enum(["multiple_choice", "open_ended"]),
  bloomLevel: z
    .enum(["remember", "understand", "apply", "analyze", "evaluate", "create"])
    .default("understand"),
  currentPrompt: z.string().trim().min(2).max(4000),
  instruction: z.string().max(600).nullable().optional(),
  points: z.number().min(0.5).max(100).default(1),
});

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  if (isRateLimited(`regen-q:${auth.user.id}`, 25, 60_000)) {
    return jsonError(
      "Muitas regenerações seguidas. Aguarde um minuto e tente novamente.",
      429
    );
  }

  try {
    const body = await request.json();
    const parsed = RegenerateQuestionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Parâmetros inválidos para refazer a questão.", 400);
    }

    const d = parsed.data;
    const question = await withCreditReservation({
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      actionType: "regenerate_question",
      costTenths: CREDIT_COSTS_TENTHS.regenerate_question,
      run: () =>
        regenerateSingleQuestionAI({
          subject: sanitizePlainText(d.subject, 120),
          educationLevel: d.educationLevel
            ? sanitizePlainText(d.educationLevel, 120)
            : null,
          topicTitle: d.topicTitle ? sanitizePlainText(d.topicTitle, 220) : null,
          topicDescription: d.topicDescription
            ? sanitizePlainText(d.topicDescription, 1000)
            : null,
          questionType: d.questionType,
          bloomLevel: d.bloomLevel,
          currentPrompt: sanitizePlainText(d.currentPrompt, 4000),
          instruction: d.instruction ? sanitizePlainText(d.instruction, 600) : null,
          points: d.points,
          teacherId: auth.user.id,
        }),
    });

    return NextResponse.json({ question });
  } catch (error) {
    if (error instanceof InsufficientCreditsError) {
      return aiRouteErrorResponse(error, error.message);
    }
    return jsonError(formatFriendlyAiError(error), 500);
  }
}
