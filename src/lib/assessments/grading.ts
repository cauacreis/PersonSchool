import type { SupabaseClient } from "@supabase/supabase-js";
import {
  classifyMasteryBand,
  computeSubmissionScorePct,
  gradeMultipleChoice,
} from "@/lib/analytics/mastery";
import { gradeOpenEndedAnswersAI } from "@/lib/ai/generators";
import type {
  AssessmentQuestionRecord,
  SubmissionAnswerRecord,
} from "@/types/domain";

export async function gradeSubmissionWithAI(params: {
  supabase: SupabaseClient;
  submissionId: string;
  subject: string;
  questions: AssessmentQuestionRecord[];
  existingAnswers: SubmissionAnswerRecord[];
}) {
  const answerByQuestionId = new Map(
    params.existingAnswers.map((a) => [a.question_id, a])
  );

  const updates: {
    submission_id: string;
    question_id: string;
    selected_option_index: number | null;
    written_answer: string | null;
    score_pct: number;
    mastery_band: "critical" | "developing" | "proficient";
    ai_feedback: string | null;
    detected_misconceptions: string[];
  }[] = [];

  const openEndedToGrade: {
    questionId: string;
    prompt: string;
    expectedAnswer: string | null;
    rubric: unknown;
    studentAnswer: string;
  }[] = [];

  for (const question of params.questions) {
    const existing = answerByQuestionId.get(question.id);

    if (question.question_type === "multiple_choice") {
      const selected = existing?.selected_option_index ?? null;
      const graded = gradeMultipleChoice(
        selected,
        question.correct_option_index
      );
      const selectedOpt =
        selected !== null && Array.isArray(question.options)
          ? question.options[selected]
          : null;
      const misconceptions =
        graded.scorePct < 100 && selectedOpt?.distractorRationale
          ? [selectedOpt.distractorRationale]
          : [];

      updates.push({
        submission_id: params.submissionId,
        question_id: question.id,
        selected_option_index: selected,
        written_answer: existing?.written_answer ?? null,
        score_pct: graded.scorePct,
        mastery_band: graded.masteryBand,
        ai_feedback:
          graded.scorePct === 100
            ? "Alternativa correta selecionada."
            : selectedOpt?.distractorRationale ||
              "Alternativa incorreta selecionada.",
        detected_misconceptions: misconceptions,
      });
    } else {
      const written = existing?.written_answer?.trim() || "";
      if (!written) {
        updates.push({
          submission_id: params.submissionId,
          question_id: question.id,
          selected_option_index: null,
          written_answer: existing?.written_answer ?? null,
          score_pct: 0,
          mastery_band: "critical",
          ai_feedback: "Questão deixada em branco.",
          detected_misconceptions: ["Não respondeu à questão dissertativa"],
        });
      } else {
        openEndedToGrade.push({
          questionId: question.id,
          prompt: question.prompt,
          expectedAnswer: question.expected_answer,
          rubric: question.rubric,
          studentAnswer: written,
        });
      }
    }
  }

  let aiGradingError: string | null = null;
  if (openEndedToGrade.length > 0) {
    try {
      const batch = await gradeOpenEndedAnswersAI({
        subject: params.subject,
        items: openEndedToGrade,
      });

      const byId = new Map(batch.results.map((r) => [r.questionId, r]));
      for (const item of openEndedToGrade) {
        const res = byId.get(item.questionId);
        const existing = answerByQuestionId.get(item.questionId);
        if (res) {
          const score = Math.round(Math.max(0, Math.min(100, res.scorePct)));
          updates.push({
            submission_id: params.submissionId,
            question_id: item.questionId,
            selected_option_index: null,
            written_answer: existing?.written_answer ?? item.studentAnswer,
            score_pct: score,
            mastery_band: classifyMasteryBand(score),
            ai_feedback: res.feedback,
            detected_misconceptions: res.detectedMisconceptions,
          });
        }
      }
    } catch (error) {
      aiGradingError =
        error instanceof Error
          ? error.message
          : "Falha temporária na correção dissertativa por IA.";
    }
  }

  if (updates.length > 0) {
    const { error: upsertError } = await params.supabase
      .from("submission_answers")
      .upsert(updates, { onConflict: "submission_id,question_id" });

    if (upsertError) {
      throw new Error(upsertError.message);
    }
  }

  const { data: latestAnswers } = await params.supabase
    .from("submission_answers")
    .select("*")
    .eq("submission_id", params.submissionId);

  const answersList = (latestAnswers || []) as SubmissionAnswerRecord[];
  const totalScorePct = computeSubmissionScorePct(
    params.questions,
    answersList
  );

  const allGraded =
    aiGradingError === null &&
    params.questions.every((q) => {
      const a = answersList.find((item) => item.question_id === q.id);
      return a && (a.score_pct !== null || a.teacher_override_score !== null);
    });

  const finalStatus = allGraded ? "graded" : "submitted";

  const { data: updatedSubmission, error: subError } = await params.supabase
    .from("submissions")
    .update({
      status: finalStatus,
      total_score_pct: totalScorePct,
      graded_at: allGraded ? new Date().toISOString() : null,
    })
    .eq("id", params.submissionId)
    .select("*")
    .single();

  if (subError) {
    throw new Error(subError.message);
  }

  return {
    submission: updatedSubmission,
    answers: answersList,
    aiGradingError,
  };
}
