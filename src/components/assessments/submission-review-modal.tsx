"use client";

import { useMemo, useState } from "react";
import { Check, RefreshCw, RotateCcw } from "lucide-react";
import { MathText } from "@/components/ui/math-text";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { MasteryBadge } from "@/components/ui/mastery-margin";
import { classifyMasteryBand } from "@/lib/analytics/mastery";
import { formatPct } from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

interface DraftEntry {
  score: string;
  note: string;
}

interface SubmissionReviewModalProps {
  submission: SubmissionRecord | null;
  student: StudentRecord | null;
  questions: AssessmentQuestionRecord[];
  answers: SubmissionAnswerRecord[];
  topics: TopicRecord[];
  busy?: boolean;
  onClose: () => void;
  onSaveAnswerGrade: (params: {
    submissionId: string;
    questionId: string;
    answerId: string | null;
    teacherOverrideScore: number | null;
    teacherOverrideNote: string | null;
  }) => Promise<boolean>;
  onRegrade?: (submissionId: string) => Promise<void>;
}

export function SubmissionReviewModal({
  submission,
  student,
  questions,
  answers,
  topics,
  busy = false,
  onClose,
  onSaveAnswerGrade,
  onRegrade,
}: SubmissionReviewModalProps) {
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const topicById = useMemo(
    () => new Map(topics.map((t) => [t.id, t])),
    [topics]
  );

  const submissionQuestions = useMemo(() => {
    if (!submission) return [];
    return questions
      .filter(
        (q) =>
          (!q.target_submission_id && (q.stage ?? 1) === 1) ||
          q.target_submission_id === submission.id
      )
      .sort((a, b) => a.order_index - b.order_index);
  }, [questions, submission]);

  const submissionAnswers = useMemo(() => {
    if (!submission) return [];
    return answers.filter((a) => a.submission_id === submission.id);
  }, [answers, submission]);

  function getBaseDraft(ans: SubmissionAnswerRecord | undefined): DraftEntry {
    const effective = ans
      ? (ans.teacher_override_score ?? ans.score_pct)
      : null;
    return {
      score:
        effective !== null && effective !== undefined
          ? String(effective)
          : "",
      note: ans?.teacher_override_note || "",
    };
  }

  async function applyGrade(
    q: AssessmentQuestionRecord,
    ans: SubmissionAnswerRecord | undefined,
    rawScore: string,
    note: string
  ) {
    if (!submission) return;
    setLocalError(null);
    const parsedScore = rawScore.trim() === "" ? null : Number(rawScore);
    if (
      parsedScore !== null &&
      (Number.isNaN(parsedScore) || parsedScore < 0 || parsedScore > 100)
    ) {
      setLocalError("Informe uma nota válida entre 0 e 100.");
      return;
    }

    setSavingQuestionId(q.id);
    try {
      const ok = await onSaveAnswerGrade({
        submissionId: submission.id,
        questionId: q.id,
        answerId: ans?.id ?? null,
        teacherOverrideScore: parsedScore,
        teacherOverrideNote: note.trim() || null,
      });
      if (ok) {
        const draftKey = `${submission.id}:${q.id}`;
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[draftKey];
          return next;
        });
      }
    } finally {
      setSavingQuestionId(null);
    }
  }

  const totalPct =
    submission?.total_score_pct !== null &&
    submission?.total_score_pct !== undefined
      ? Number(submission.total_score_pct)
      : null;

  return (
    <ModalDialog
      open={Boolean(submission)}
      onClose={() => !busy && !savingQuestionId && onClose()}
      title={
        submission
          ? `Correção e revisão — ${student?.display_name || "Aluno"}`
          : "Correção"
      }
      description="Altere somente as questões que quiser corrigir manualmente. As demais mantêm a correção automática."
      size="lg"
    >
      {submission ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <MasteryBadge
                band={
                  totalPct === null ? "unmeasured" : classifyMasteryBand(totalPct)
                }
                scorePct={totalPct}
              />
              <span className="text-xs text-[var(--ink-secondary)]">
                {submission.status === "graded"
                  ? "Correção concluída"
                  : "Pendente de revisão manual"}
              </span>
            </div>
            {onRegrade ? (
              <button
                type="button"
                disabled={busy || Boolean(savingQuestionId)}
                onClick={() => onRegrade(submission.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Reprocessar automáticas com IA</span>
              </button>
            ) : null}
          </div>

          {localError ? (
            <div
              role="alert"
              className="rounded-lg bg-[var(--mastery-critical-soft)] px-3 py-2 text-xs text-[var(--mastery-critical)]"
            >
              {localError}
            </div>
          ) : null}

          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
            {submissionQuestions.map((q, idx) => {
              const ans = submissionAnswers.find((a) => a.question_id === q.id);
              const draftKey = `${submission.id}:${q.id}`;
              const draft = drafts[draftKey] ?? getBaseDraft(ans);
              const topic = q.topic_id ? topicById.get(q.topic_id) : null;
              const hasOverride =
                ans?.teacher_override_score !== null &&
                ans?.teacher_override_score !== undefined;
              const effectiveScore = ans
                ? (ans.teacher_override_score ?? ans.score_pct)
                : null;
              const isSavingThis = savingQuestionId === q.id;

              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[var(--ink-primary)]">
                        Questão {idx + 1}
                      </span>
                      {topic ? <span>· {topic.title}</span> : null}
                      <span className="font-mono-num">· {q.points} pt</span>
                      {q.manual_grading ? (
                        <span className="rounded bg-[var(--mastery-developing-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--mastery-developing)]">
                          Correção manual
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {hasOverride ? (
                        <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                          Ajustada manualmente
                        </span>
                      ) : null}
                      <span className="font-mono-num font-medium text-[var(--ink-primary)]">
                        Nota: {formatPct(effectiveScore)}
                      </span>
                    </div>
                  </div>

                  <p className="mt-2 text-sm font-medium text-[var(--ink-primary)]">
                    <MathText text={q.prompt} />
                  </p>

                  {q.question_type === "multiple_choice" ? (
                    <div className="mt-2 space-y-1 text-xs">
                      <p className="text-[var(--ink-secondary)]">
                        Marcação do aluno:{" "}
                        <span className="font-medium text-[var(--ink-primary)]">
                          {ans?.selected_option_index !== null &&
                          ans?.selected_option_index !== undefined &&
                          Array.isArray(q.options)
                            ? `${String.fromCharCode(65 + ans.selected_option_index)}) ${
                                q.options[ans.selected_option_index]?.label || ""
                              }`
                            : "Não respondida"}
                        </span>
                      </p>
                      {typeof q.correct_option_index === "number" &&
                      Array.isArray(q.options) &&
                      q.options[q.correct_option_index] ? (
                        <p className="text-[var(--mastery-proficient)]">
                          Gabarito atual:{" "}
                          {String.fromCharCode(65 + q.correct_option_index)}){" "}
                          <MathText
                            text={q.options[q.correct_option_index].label}
                          />
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <div className="rounded-lg bg-[var(--bg-page)] p-3 text-sm text-[var(--ink-primary)]">
                        {ans?.written_answer || "(Em branco)"}
                      </div>
                      {q.expected_answer ? (
                        <p className="text-xs text-[var(--ink-muted)]">
                          Resposta esperada:{" "}
                          <span className="text-[var(--ink-secondary)]">
                            <MathText text={q.expected_answer} />
                          </span>
                        </p>
                      ) : null}
                    </div>
                  )}

                  {ans?.ai_feedback ? (
                    <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                      Feedback automático: {ans.ai_feedback}
                    </p>
                  ) : null}

                  <div className="mt-3 space-y-2 border-t border-[var(--hairline)] pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium text-[var(--ink-muted)] mr-1">
                        Atalhos:
                      </span>
                      {[
                        { label: "Errada (0%)", value: "0" },
                        { label: "Parcial (50%)", value: "50" },
                        { label: "Correta (100%)", value: "100" },
                      ].map((preset) => {
                        const isPresetActive =
                          draft.score.trim() === preset.value;
                        return (
                          <button
                            key={preset.value}
                            type="button"
                            disabled={busy || isSavingThis}
                            onClick={() => {
                              setDrafts((prev) => ({
                                ...prev,
                                [draftKey]: { ...draft, score: preset.value },
                              }));
                              void applyGrade(q, ans, preset.value, draft.note);
                            }}
                            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                              isPresetActive
                                ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                                : "border-[var(--hairline-strong)] bg-[var(--bg-card)] text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                            }`}
                          >
                            {isPresetActive ? (
                              <Check className="h-3 w-3" strokeWidth={2} />
                            ) : null}
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                      {hasOverride && ans ? (
                        <button
                          type="button"
                          disabled={busy || isSavingThis}
                          onClick={() => {
                            setDrafts((prev) => {
                              const next = { ...prev };
                              delete next[draftKey];
                              return next;
                            });
                            void onSaveAnswerGrade({
                              submissionId: submission.id,
                              questionId: q.id,
                              answerId: ans.id,
                              teacherOverrideScore: null,
                              teacherOverrideNote: null,
                            });
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--hairline)] px-2 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--bg-raised)] hover:text-[var(--ink-primary)]"
                        >
                          <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                          <span>Voltar para automática</span>
                        </button>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-end gap-2">
                      <div>
                        <label className="block text-[11px] text-[var(--ink-muted)]">
                          Nota manual (0-100)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="1"
                          value={draft.score}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [draftKey]: { ...draft, score: e.target.value },
                            }))
                          }
                          className="ps-input mt-0.5 w-28 py-1 font-mono-num text-xs"
                        />
                      </div>
                      <div className="flex-1 min-w-[180px]">
                        <label className="block text-[11px] text-[var(--ink-muted)]">
                          Observação para o aluno (opcional)
                        </label>
                        <input
                          type="text"
                          value={draft.note}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [draftKey]: { ...draft, note: e.target.value },
                            }))
                          }
                          placeholder="Ex: Considerado correto pelo método alternativo"
                          className="ps-input mt-0.5 py-1 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busy || isSavingThis}
                        onClick={() =>
                          void applyGrade(q, ans, draft.score, draft.note)
                        }
                        className="inline-flex h-8 items-center rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                      >
                        {isSavingThis ? "Salvando..." : "Aplicar nota"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
