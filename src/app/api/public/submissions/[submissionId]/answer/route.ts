import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/api/http";
import { getClientIp, isRateLimited } from "@/lib/security/rate-limit";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { verifyTokenHash } from "@/lib/security/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";

const SaveAnswerSchema = z.object({
  questionId: z.string().uuid(),
  selectedOptionIndex: z.number().int().min(0).max(5).nullable().optional(),
  writtenAnswer: z.string().max(15000).nullable().optional(),
  tabSwitchCount: z.number().int().min(0).max(500).optional(),
  pasteAttemptCount: z.number().int().min(0).max(500).optional(),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ submissionId: string }> }
) {
  const ip = getClientIp(request);
  if (isRateLimited(`pub-save:${ip}`, 180, 60_000)) {
    return jsonError("Limite de salvamento automático atingido.", 429);
  }

  if (!hasSupabaseAdminEnv()) {
    return jsonError("Serviço indisponível.", 503);
  }

  const sessionToken = request.headers.get("x-session-token");
  if (!sessionToken) {
    return jsonError("Token de sessão ausente.", 401);
  }

  const { submissionId } = await context.params;

  try {
    const body = await request.json();
    const parsed = SaveAnswerSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Resposta inválida.", 400);
    }

    const admin = createAdminClient();
    const { data: submission } = await admin
      .from("submissions")
      .select("id, assessment_id, session_token_hash, status")
      .eq("id", submissionId)
      .maybeSingle();

    if (!submission) {
      return jsonError("Sessão de resposta não encontrada.", 404);
    }

    if (!verifyTokenHash(sessionToken, submission.session_token_hash)) {
      return jsonError("Sessão inválida para esta submissão.", 403);
    }

    if (submission.status !== "in_progress") {
      return jsonError("Esta avaliação já foi enviada.", 409);
    }

    const { data: question } = await admin
      .from("assessment_questions")
      .select("id, question_type")
      .eq("id", parsed.data.questionId)
      .eq("assessment_id", submission.assessment_id)
      .maybeSingle();

    if (!question) {
      return jsonError("Questão não pertence a esta avaliação.", 404);
    }

    const cleanWritten =
      parsed.data.writtenAnswer !== undefined &&
      parsed.data.writtenAnswer !== null
        ? sanitizePlainText(parsed.data.writtenAnswer, 15000)
        : null;

    const { error: upsertError } = await admin
      .from("submission_answers")
      .upsert(
        {
          submission_id: submissionId,
          question_id: question.id,
          selected_option_index:
            question.question_type === "multiple_choice"
              ? parsed.data.selectedOptionIndex ?? null
              : null,
          written_answer:
            question.question_type === "open_ended" ? cleanWritten : null,
        },
        { onConflict: "submission_id,question_id" }
      );

    if (upsertError) {
      return jsonError("Erro ao salvar resposta.", 500);
    }

    if (
      parsed.data.tabSwitchCount !== undefined ||
      parsed.data.pasteAttemptCount !== undefined
    ) {
      const telemetryPatch: Record<string, number> = {};
      if (parsed.data.tabSwitchCount !== undefined) {
        telemetryPatch.tab_switch_count = parsed.data.tabSwitchCount;
      }
      if (parsed.data.pasteAttemptCount !== undefined) {
        telemetryPatch.paste_attempt_count = parsed.data.pasteAttemptCount;
      }
      await admin
        .from("submissions")
        .update(telemetryPatch)
        .eq("id", submissionId);
    }

    return NextResponse.json({ saved: true });
  } catch {
    return jsonError("Erro ao salvar resposta.", 500);
  }
}
