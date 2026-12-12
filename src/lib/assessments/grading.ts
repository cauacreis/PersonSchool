import type { SupabaseClient } from "@supabase/supabase-js";
import {
  classifyMasteryBand,
  computeSubmissionScorePct,
  gradeMultipleChoice,
} from "@/lib/analytics/mastery";
import { gradeOpenEndedAnswersAI } from "@/lib/ai/generators";
import { isMissingColumnError, omitKeys } from "@/lib/supabase/schema-compat";
import type {
  AssessmentQuestionRecord,
  SubmissionAnswerRecord,
  TopicRecord,
} from "@/types/domain";

export function buildStudentImprovementSummary(params: {
  questions: AssessmentQuestionRecord[];
  answers: SubmissionAnswerRecord[];
  topics?: TopicRecord[];
}): string {
  const topicMap = new Map((params.topics || []).map((t) => [t.id, t.title]));
  const answerByQ = new Map(params.answers.map((a) => [a.question_id, a]));

  const weakTopics = new Set<string>();
  const concreteTips: string[] = [];

  for (const q of params.questions) {
    const ans = answerByQ.get(q.id);
    const score = ans?.teacher_override_score ?? ans?.score_pct ?? null;
    if (score === null) continue;
    if (score < 75) {
      if (q.topic_id && topicMap.has(q.topic_id)) {
        weakTopics.add(topicMap.get(q.topic_id)!);
      }
      if (Array.isArray(ans?.improvement_points)) {
        for (const tip of ans.improvement_points) {
          if (tip && !concreteTips.includes(tip)) {
            concreteTips.push(tip);
          }
        }
      } else if (
        Array.isArray(ans?.detected_misconceptions) &&
        ans.detected_misconceptions.length > 0
      ) {
        const tip = `Atenção: ${ans.detected_misconceptions[0]}`;
        if (!concreteTips.includes(tip)) concreteTips.push(tip);
      }
    }
  }

  if (weakTopics.size === 0 && concreteTips.length === 0) {
    return "Ótimo desempenho! Continue praticando questões de aprofundamento para manter o conteúdo consolidado.";
  }

  const parts: string[] = [];
  if (weakTopics.size > 0) {
    parts.push(`Revise com prioridade: ${[...weakTopics].slice(0, 4).join(", ")}.`);
  }
  if (concreteTips.length > 0) {
    parts.push(`Pontos de melhoria: ${concreteTips.slice(0, 4).join(" | ")}.`);
  }
  return parts.join(" ");
}

export interface AnswerUpsertPayload {
  submission_id: string;
  question_id: string;
  selected_option_index: number | null;
  written_answer: string | null;
  score_pct: number | null;
  mastery_band: "critical" | "developing" | "proficient" | null;
  ai_feedback: string | null;
  detected_misconceptions: string[];
  improvement_points: string[];
}

export function buildMultipleChoiceGradingUpdate(params: {
  submissionId: string;
  question: AssessmentQuestionRecord;
  existing?: Pick<
    SubmissionAnswerRecord,
    | "selected_option_index"
    | "written_answer"
    | "teacher_override_score"
  > | null;
}): AnswerUpsertPayload {
  const selected = params.existing?.selected_option_index ?? null;
  const graded = gradeMultipleChoice(
    selected,
    params.question.correct_option_index
  );
  const selectedOpt =
    selected !== null && Array.isArray(params.question.options)
      ? params.question.options[selected]
      : null;
  const misconceptions =
    graded.scorePct < 100 && selectedOpt?.distractorRationale
      ? [selectedOpt.distractorRationale]
      : [];
  const improvementPoints =
    graded.scorePct === 100
      ? []
      : [
          selectedOpt?.distractorRationale
            ? `Atenção ao erro nesta alternativa: ${selectedOpt.distractorRationale}.`
            : "Releia o enunciado com calma e confira passo a passo a resolução antes de marcar.",
        ];
  const hasOverride =
    typeof params.existing?.teacher_override_score === "number" &&
    !Number.isNaN(params.existing.teacher_override_score);

  return {
    submission_id: params.submissionId,
    question_id: params.question.id,
    selected_option_index: selected,
    written_answer: params.existing?.written_answer ?? null,
    score_pct: graded.scorePct,
    mastery_band: hasOverride
      ? classifyMasteryBand(params.existing!.teacher_override_score!)
      : graded.masteryBand,
    ai_feedback:
      graded.scorePct === 100
        ? "Alternativa correta selecionada."
        : selectedOpt?.distractorRationale ||
          "Alternativa incorreta selecionada.",
    detected_misconceptions: misconceptions,
    improvement_points: improvementPoints,
  };
}

export async function gradeSubmissionWithAI(params: {
  supabase: SupabaseClient;
  submissionId: string;
  subject: string;
  questions: AssessmentQuestionRecord[];
  existingAnswers: SubmissionAnswerRecord[];
  topics?: TopicRecord[];
  finalizeSubmission?: boolean;
  teacherId?: string | null;
  includeManualQuestions?: boolean;
}) {
  const answerByQuestionId = new Map(
    params.existingAnswers.map((a) => [a.question_id, a])
  );

  const updates: AnswerUpsertPayload[] = [];

  const openEndedToGrade: {
    questionId: string;
    prompt: string;
    expectedAnswer: string | null;
    rubric: unknown;
    studentAnswer: string;
  }[] = [];

  for (const question of params.questions) {
    const existing = answerByQuestionId.get(question.id);
    const hasOverride =
      typeof existing?.teacher_override_score === "number" &&
      !Number.isNaN(existing.teacher_override_score);

    if (question.manual_grading && !params.includeManualQuestions) {
      updates.push({
        submission_id: params.submissionId,
        question_id: question.id,
        selected_option_index:
          question.question_type === "multiple_choice"
            ? existing?.selected_option_index ?? null
            : null,
        written_answer:
          question.question_type === "open_ended"
            ? existing?.written_answer ?? null
            : existing?.written_answer ?? null,
        score_pct: existing?.score_pct ?? null,
        mastery_band: hasOverride
          ? classifyMasteryBand(existing!.teacher_override_score!)
          : (existing?.mastery_band ?? null),
        ai_feedback:
          existing?.ai_feedback || "Aguardando correção manual do professor.",
        detected_misconceptions: Array.isArray(existing?.detected_misconceptions)
          ? existing.detected_misconceptions
          : [],
        improvement_points: Array.isArray(existing?.improvement_points)
          ? existing.improvement_points
          : [],
      });
      continue;
    }

    if (question.question_type === "multiple_choice") {
      updates.push(
        buildMultipleChoiceGradingUpdate({
          submissionId: params.submissionId,
          question,
          existing,
        })
      );
    } else {
      const written = existing?.written_answer?.trim() || "";
      if (!written) {
        updates.push({
          submission_id: params.submissionId,
          question_id: question.id,
          selected_option_index: null,
          written_answer: existing?.written_answer ?? null,
          score_pct: 0,
          mastery_band: hasOverride
            ? classifyMasteryBand(existing!.teacher_override_score!)
            : "critical",
          ai_feedback: "Questão deixada em branco.",
          detected_misconceptions: ["Não respondeu à questão dissertativa"],
          improvement_points: [
            "Tente registrar pelo menos o raciocínio inicial ou os dados do problema mesmo quando tiver dúvida.",
          ],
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
        teacherId: params.teacherId,
      });

      const byId = new Map(batch.results.map((r) => [r.questionId, r]));
      for (const item of openEndedToGrade) {
        const res = byId.get(item.questionId);
        const existing = answerByQuestionId.get(item.questionId);
        if (res) {
          const score = Math.round(Math.max(0, Math.min(100, res.scorePct)));
          const hasOverride =
            typeof existing?.teacher_override_score === "number" &&
            !Number.isNaN(existing.teacher_override_score);
          updates.push({
            submission_id: params.submissionId,
            question_id: item.questionId,
            selected_option_index: null,
            written_answer: existing?.written_answer ?? item.studentAnswer,
            score_pct: score,
            mastery_band: hasOverride
              ? classifyMasteryBand(existing!.teacher_override_score!)
              : classifyMasteryBand(score),
            ai_feedback: res.feedback,
            detected_misconceptions: res.detectedMisconceptions,
            improvement_points:
              Array.isArray(res.improvementPoints) &&
              res.improvementPoints.length > 0
                ? res.improvementPoints
                : score < 85
                  ? [res.feedback]
                  : [],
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
      if (isMissingColumnError(upsertError)) {
        const compatUpdates = updates.map((u) =>
          omitKeys(u as unknown as Record<string, unknown>, [
            "improvement_points",
          ])
        );
        const { error: retryErr } = await params.supabase
          .from("submission_answers")
          .upsert(compatUpdates, { onConflict: "submission_id,question_id" });
        if (retryErr) throw new Error(retryErr.message);
      } else {
        throw new Error(upsertError.message);
      }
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
  const improvementSummary = buildStudentImprovementSummary({
    questions: params.questions,
    answers: answersList,
    topics: params.topics,
  });

  const subUpdate: Record<string, unknown> = {
    status: finalStatus,
    total_score_pct: totalScorePct,
    graded_at: allGraded ? new Date().toISOString() : null,
    improvement_summary: improvementSummary,
  };
  if (params.finalizeSubmission !== undefined) {
    subUpdate.finalized_by_student = params.finalizeSubmission;
  }

  let { data: updatedSubmission, error: subError } = await params.supabase
    .from("submissions")
    .update(subUpdate)
    .eq("id", params.submissionId)
    .select("*")
    .single();

  if (subError && isMissingColumnError(subError)) {
    const retry = await params.supabase
      .from("submissions")
      .update({
        status: finalStatus,
        total_score_pct: totalScorePct,
        graded_at: allGraded ? new Date().toISOString() : null,
      })
      .eq("id", params.submissionId)
      .select("*")
      .single();
    updatedSubmission = retry.data;
    subError = retry.error;
  }

  if (subError) {
    throw new Error(subError.message);
  }

  return {
    submission: updatedSubmission,
    answers: answersList,
    aiGradingError,
    improvementSummary,
  };
}
