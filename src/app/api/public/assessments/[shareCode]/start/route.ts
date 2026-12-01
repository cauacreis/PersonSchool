import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/api/http";
import { getClientIp, isRateLimited } from "@/lib/security/rate-limit";
import {
  generateSessionToken,
  hashToken,
  verifyTokenHash,
} from "@/lib/security/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";

const StartSubmissionSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  externalIdentifier: z.string().trim().max(80).optional().nullable(),
  resumeSubmissionId: z.string().uuid().optional(),
  sessionToken: z.string().min(16).max(200).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ shareCode: string }> }
) {
  const ip = getClientIp(request);
  if (isRateLimited(`pub-start:${ip}`, 30, 60_000)) {
    return jsonError("Muitas tentativas seguidas. Aguarde um minuto.", 429);
  }

  if (!hasSupabaseAdminEnv()) {
    return jsonError("Serviço temporariamente indisponível.", 503);
  }

  const { shareCode } = await context.params;
  const normalizedCode = shareCode.trim().toUpperCase();

  try {
    const body = await request.json();
    const parsed = StartSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Informe seu nome completo para iniciar.", 400);
    }

    const admin = createAdminClient();
    const { data: assessment } = await admin
      .from("assessments")
      .select("id, class_id, is_published, status, allow_student_feedback")
      .eq("share_code", normalizedCode)
      .maybeSingle();

    if (!assessment) {
      return jsonError("Avaliação não encontrada.", 404);
    }

    // Attempt safe token-verified resume if client has stored session
    if (parsed.data.resumeSubmissionId && parsed.data.sessionToken) {
      const { data: existingSub } = await admin
        .from("submissions")
        .select("id, assessment_id, student_id, session_token_hash, status, total_score_pct, submitted_at")
        .eq("id", parsed.data.resumeSubmissionId)
        .eq("assessment_id", assessment.id)
        .maybeSingle();

      if (
        existingSub &&
        verifyTokenHash(parsed.data.sessionToken, existingSub.session_token_hash)
      ) {
        const [{ data: student }, { data: answers }] = await Promise.all([
          admin
            .from("students")
            .select("display_name, external_identifier")
            .eq("id", existingSub.student_id)
            .single(),
          admin
            .from("submission_answers")
            .select("question_id, selected_option_index, written_answer, score_pct, ai_feedback")
            .eq("submission_id", existingSub.id),
        ]);

        return NextResponse.json({
          resumed: true,
          submissionId: existingSub.id,
          sessionToken: parsed.data.sessionToken,
          status: existingSub.status,
          totalScorePct: assessment.allow_student_feedback
            ? existingSub.total_score_pct
            : null,
          submittedAt: existingSub.submitted_at,
          studentName: student?.display_name || "",
          answers: (answers || []).map((a) => ({
            questionId: a.question_id,
            selectedOptionIndex: a.selected_option_index,
            writtenAnswer: a.written_answer,
            scorePct:
              existingSub.status !== "in_progress" &&
              assessment.allow_student_feedback
                ? a.score_pct
                : null,
            feedback:
              existingSub.status !== "in_progress" &&
              assessment.allow_student_feedback
                ? a.ai_feedback
                : null,
          })),
        });
      }
    }

    if (!assessment.is_published || assessment.status !== "open") {
      return jsonError(
        "Esta avaliação está encerrada para novas respostas.",
        403
      );
    }

    const displayName = parsed.data.displayName?.trim();
    if (!displayName || displayName.length < 2) {
      return jsonError("Informe seu nome para iniciar.", 400);
    }

    const externalId = parsed.data.externalIdentifier?.trim() || null;
    let studentId: string | null = null;

    if (externalId) {
      const { data: matchedStudent } = await admin
        .from("students")
        .select("id")
        .eq("class_id", assessment.class_id)
        .eq("external_identifier", externalId)
        .maybeSingle();
      if (matchedStudent) {
        studentId = matchedStudent.id;
      }
    }

    if (!studentId) {
      const { data: createdStudent, error: studentError } = await admin
        .from("students")
        .insert({
          class_id: assessment.class_id,
          display_name: displayName,
          external_identifier: externalId,
        })
        .select("id")
        .single();

      if (studentError || !createdStudent) {
        return jsonError("Não foi possível registrar o aluno.", 500);
      }
      studentId = createdStudent.id;
    }

    const sessionToken = generateSessionToken();
    const sessionTokenHash = hashToken(sessionToken);

    const { data: submission, error: subError } = await admin
      .from("submissions")
      .insert({
        assessment_id: assessment.id,
        student_id: studentId,
        session_token_hash: sessionTokenHash,
        status: "in_progress",
      })
      .select("id, status")
      .single();

    if (subError || !submission) {
      return jsonError("Não foi possível iniciar sua avaliação.", 500);
    }

    return NextResponse.json(
      {
        resumed: false,
        submissionId: submission.id,
        sessionToken,
        status: submission.status,
        studentName: displayName,
        answers: [],
      },
      { status: 201 }
    );
  } catch {
    return jsonError("Erro ao iniciar sessão de resposta.", 500);
  }
}
