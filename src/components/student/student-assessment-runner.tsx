"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, ArrowRight, Check } from "lucide-react";
import { BrandMark } from "@/components/layout/app-header";
import { ASSESSMENT_TYPE_LABELS, formatPct } from "@/lib/utils";
import type { AssessmentType, PublicQuestionPayload } from "@/types/domain";

interface AssessmentInfo {
  id: string;
  title: string;
  instructions: string;
  assessmentType: AssessmentType;
  allowStudentFeedback: boolean;
  classTitle: string;
  subject: string;
  educationLevel: string | null;
}

interface AnswerState {
  selectedOptionIndex: number | null;
  writtenAnswer: string;
}

interface FeedbackItem {
  questionId: string;
  scorePct: number | null;
  feedback: string | null;
}

export function StudentAssessmentRunner({
  shareCode,
}: {
  shareCode: string;
}) {
  const normalizedCode = shareCode.trim().toUpperCase();
  const storageKey = `personschool_sub_${normalizedCode}`;

  const [loading, setLoading] = useState(true);
  const [closedMessage, setClosedMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<AssessmentInfo | null>(null);
  const [questions, setQuestions] = useState<PublicQuestionPayload[]>([]);

  // Session state
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [studentName, setStudentName] = useState("");
  const [externalId, setExternalId] = useState("");
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<"intro" | "answering" | "review" | "done">(
    "intro"
  );

  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">(
    "idle"
  );
  const [submitting, setSubmitting] = useState(false);
  const [finalScorePct, setFinalScorePct] = useState<number | null>(null);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackItem[]>([]);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/public/assessments/${normalizedCode}`);
        const body = await res.json();
        if (!active) return;

        if (!res.ok) {
          setErrorMsg(body.error || "Código de avaliação não encontrado.");
          setLoading(false);
          return;
        }

        if (body.closed) {
          setClosedMessage(
            `"${body.title}" não está aberta para respostas no momento.`
          );
          setLoading(false);
          return;
        }

        setAssessment(body.assessment);
        setQuestions(body.questions || []);

        // Try resuming saved session
        const rawStored = localStorage.getItem(storageKey);
        if (rawStored) {
          try {
            const parsed = JSON.parse(rawStored) as {
              submissionId: string;
              sessionToken: string;
            };
            if (parsed.submissionId && parsed.sessionToken) {
              const resumeRes = await fetch(
                `/api/public/assessments/${normalizedCode}/start`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    resumeSubmissionId: parsed.submissionId,
                    sessionToken: parsed.sessionToken,
                  }),
                }
              );
              if (resumeRes.ok && active) {
                const resumeBody = await resumeRes.json();
                if (resumeBody.resumed) {
                  setSubmissionId(resumeBody.submissionId);
                  setSessionToken(resumeBody.sessionToken);
                  setStudentName(resumeBody.studentName || "");

                  const restored: Record<string, AnswerState> = {};
                  const fb: FeedbackItem[] = [];
                  for (const a of resumeBody.answers || []) {
                    restored[a.questionId] = {
                      selectedOptionIndex:
                        a.selectedOptionIndex !== undefined
                          ? a.selectedOptionIndex
                          : null,
                      writtenAnswer: a.writtenAnswer || "",
                    };
                    if (a.scorePct !== null || a.feedback) {
                      fb.push({
                        questionId: a.questionId,
                        scorePct: a.scorePct,
                        feedback: a.feedback,
                      });
                    }
                  }
                  setAnswers(restored);
                  if (resumeBody.status !== "in_progress") {
                    setFinalScorePct(resumeBody.totalScorePct ?? null);
                    setFeedbackItems(fb);
                    setPhase("done");
                  } else {
                    setPhase("answering");
                  }
                }
              }
            }
          } catch {
            // Ignore malformed local session
          }
        }
      } catch {
        if (active) setErrorMsg("Não foi possível carregar a avaliação.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [normalizedCode, storageKey]);

  const persistSingleAnswer = useCallback(
    async (questionId: string, state: AnswerState) => {
      if (!submissionId || !sessionToken) return;
      setSaveStatus("saving");
      try {
        const res = await fetch(
          `/api/public/submissions/${submissionId}/answer`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              "X-Session-Token": sessionToken,
            },
            body: JSON.stringify({
              questionId,
              selectedOptionIndex: state.selectedOptionIndex,
              writtenAnswer: state.writtenAnswer,
            }),
          }
        );
        if (res.ok) {
          setSaveStatus("saved");
        }
      } catch {
        setSaveStatus("idle");
      }
    },
    [sessionToken, submissionId]
  );

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (studentName.trim().length < 2) {
      setErrorMsg("Informe seu nome completo para iniciar.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/assessments/${normalizedCode}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: studentName.trim(),
          externalIdentifier: externalId.trim() || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível iniciar.");
        return;
      }

      setSubmissionId(body.submissionId);
      setSessionToken(body.sessionToken);
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          submissionId: body.submissionId,
          sessionToken: body.sessionToken,
        })
      );
      setPhase("answering");
    } catch {
      setErrorMsg("Erro ao iniciar avaliação.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleSelectOption(questionId: string, optionIndex: number) {
    const nextState: AnswerState = {
      selectedOptionIndex: optionIndex,
      writtenAnswer: answers[questionId]?.writtenAnswer || "",
    };
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    void persistSingleAnswer(questionId, nextState);
  }

  function handleChangeWritten(questionId: string, text: string) {
    const nextState: AnswerState = {
      selectedOptionIndex: answers[questionId]?.selectedOptionIndex ?? null,
      writtenAnswer: text,
    };
    setAnswers((prev) => ({ ...prev, [questionId]: nextState }));
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void persistSingleAnswer(questionId, nextState);
    }, 650);
  }

  async function handleSubmitAll() {
    if (!submissionId || !sessionToken) return;
    setErrorMsg(null);
    setSubmitting(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    try {
      const payloadAnswers = questions.map((q) => ({
        questionId: q.id,
        selectedOptionIndex: answers[q.id]?.selectedOptionIndex ?? null,
        writtenAnswer: answers[q.id]?.writtenAnswer ?? null,
      }));

      const res = await fetch(
        `/api/public/submissions/${submissionId}/submit`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Session-Token": sessionToken,
          },
          body: JSON.stringify({ answers: payloadAnswers }),
        }
      );
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível enviar suas respostas.");
        return;
      }

      setFinalScorePct(body.totalScorePct ?? null);
      setFeedbackItems(body.feedbackItems || []);
      setPhase("done");
    } catch {
      setErrorMsg("Erro de rede ao enviar respostas.");
    } finally {
      setSubmitting(false);
    }
  }

  function isQuestionAnswered(q: PublicQuestionPayload): boolean {
    const ans = answers[q.id];
    if (!ans) return false;
    if (q.questionType === "multiple_choice") {
      return ans.selectedOptionIndex !== null;
    }
    return ans.writtenAnswer.trim().length > 0;
  }

  const answeredCount = questions.filter(isQuestionAnswered).length;
  const activeQuestion = questions[currentIndex] || null;

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <header className="border-b border-[var(--hairline)] bg-[var(--bg-card)]">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <Link href="/">
            <BrandMark />
          </Link>
          <span className="font-mono-num text-xs text-[var(--ink-muted)]">
            {normalizedCode}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8">
        {loading ? (
          <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--ink-secondary)]">
            Carregando avaliação...
          </div>
        ) : closedMessage ? (
          <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-8 text-center">
            <h1 className="font-editorial text-2xl text-[var(--ink-primary)]">
              Avaliação indisponível
            </h1>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              {closedMessage}
            </p>
          </div>
        ) : errorMsg && !assessment ? (
          <div className="rounded-2xl border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] p-6 text-sm text-[var(--mastery-critical)]">
            {errorMsg}
          </div>
        ) : assessment ? (
          <>
            {/* INTRO PHASE */}
            {phase === "intro" ? (
              <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-6 sm:p-8">
                <p className="text-xs font-medium text-[var(--accent)]">
                  {assessment.subject} ·{" "}
                  {ASSESSMENT_TYPE_LABELS[assessment.assessmentType]}
                </p>
                <h1 className="mt-1 font-editorial text-2xl font-normal text-[var(--ink-primary)] sm:text-3xl">
                  {assessment.title}
                </h1>
                {assessment.instructions ? (
                  <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {assessment.instructions}
                  </p>
                ) : null}

                <p className="mt-4 font-mono-num text-xs text-[var(--ink-muted)]">
                  {questions.length} questões · Salvamento automático durante o preenchimento
                </p>

                {errorMsg ? (
                  <div
                    role="alert"
                    className="mt-4 flex items-center gap-2 rounded-lg border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] px-3 py-2 text-sm text-[var(--mastery-critical)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span>{errorMsg}</span>
                  </div>
                ) : null}

                <form onSubmit={handleStart} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="student-name"
                      className="block text-sm font-medium text-[var(--ink-primary)]"
                    >
                      Seu nome completo
                    </label>
                    <input
                      id="student-name"
                      type="text"
                      required
                      minLength={2}
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      className="ps-input mt-1.5"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="student-ext-id"
                      className="block text-sm font-medium text-[var(--ink-primary)]"
                    >
                      Matrícula ou e-mail (opcional)
                    </label>
                    <input
                      id="student-ext-id"
                      type="text"
                      value={externalId}
                      onChange={(e) => setExternalId(e.target.value)}
                      className="ps-input mt-1.5"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    {submitting ? "Iniciando..." : "Começar agora"}
                  </button>
                </form>
              </div>
            ) : null}

            {/* ANSWERING PHASE */}
            {phase === "answering" && activeQuestion ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                  <span>{studentName}</span>
                  <span className="font-mono-num">
                    {saveStatus === "saving"
                      ? "Salvando..."
                      : saveStatus === "saved"
                        ? "Salvo"
                        : `${answeredCount}/${questions.length} respondidas`}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width] duration-200"
                    style={{
                      width: `${
                        questions.length > 0
                          ? (answeredCount / questions.length) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>

                {/* Quick question pills */}
                <div className="flex flex-wrap gap-1.5">
                  {questions.map((q, idx) => {
                    const answered = isQuestionAnswered(q);
                    const isCurrent = idx === currentIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIndex(idx)}
                        className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 font-mono-num text-xs transition-colors ${
                          isCurrent
                            ? "border-[var(--accent)] bg-[var(--accent)] font-medium text-white"
                            : answered
                              ? "border-[#B9DEC8] bg-[var(--mastery-proficient-soft)] text-[var(--mastery-proficient)]"
                              : "border-[var(--hairline)] bg-[var(--bg-card)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                    <span className="font-mono-num">
                      Questão {currentIndex + 1} de {questions.length}
                    </span>
                    {activeQuestion.topicTitle ? (
                      <span>{activeQuestion.topicTitle}</span>
                    ) : null}
                  </div>

                  <p className="mt-3 text-base leading-relaxed font-medium text-[var(--ink-primary)]">
                    {activeQuestion.prompt}
                  </p>

                  {activeQuestion.questionType === "multiple_choice" &&
                  Array.isArray(activeQuestion.options) ? (
                    <div className="mt-5 space-y-2.5">
                      {activeQuestion.options.map((opt, optIdx) => {
                        const selected =
                          answers[activeQuestion.id]?.selectedOptionIndex ===
                          optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() =>
                              handleSelectOption(activeQuestion.id, optIdx)
                            }
                            aria-pressed={selected}
                            className={`flex min-h-12 w-full items-center gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors ${
                              selected
                                ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--ink-primary)]"
                                : "border-[var(--hairline-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-raised)]"
                            }`}
                          >
                            <span
                              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono-num text-xs ${
                                selected
                                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                                  : "border-[var(--hairline)] bg-[var(--bg-card)] text-[var(--ink-muted)]"
                              }`}
                            >
                              {selected ? (
                                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                              ) : (
                                String.fromCharCode(65 + optIdx)
                              )}
                            </span>
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-5">
                      <label
                        htmlFor={`open-q-${activeQuestion.id}`}
                        className="block text-xs font-medium text-[var(--ink-muted)]"
                      >
                        Escreva sua resposta e justificativa
                      </label>
                      <textarea
                        id={`open-q-${activeQuestion.id}`}
                        rows={6}
                        value={answers[activeQuestion.id]?.writtenAnswer || ""}
                        onChange={(e) =>
                          handleChangeWritten(activeQuestion.id, e.target.value)
                        }
                        onBlur={(e) =>
                          void persistSingleAnswer(activeQuestion.id, {
                            selectedOptionIndex: null,
                            writtenAnswer: e.target.value,
                          })
                        }
                        className="ps-input mt-1.5 resize-y"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                    className="inline-flex h-11 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)] disabled:opacity-40"
                  >
                    <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
                    <span>Anterior</span>
                  </button>

                  {currentIndex < questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentIndex((i) =>
                          Math.min(questions.length - 1, i + 1)
                        )
                      }
                      className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                      <span>Próxima</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPhase("review")}
                      className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                      <span>Revisar e enviar</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              </div>
            ) : null}

            {/* REVIEW PHASE */}
            {phase === "review" ? (
              <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-6 space-y-5">
                <div>
                  <h2 className="font-editorial text-2xl font-normal text-[var(--ink-primary)]">
                    Revisão antes do envio
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                    Você respondeu {answeredCount} de {questions.length} questões.
                  </p>
                </div>

                {errorMsg ? (
                  <div
                    role="alert"
                    className="rounded-lg bg-[var(--mastery-critical-soft)] px-3 py-2 text-sm text-[var(--mastery-critical)]"
                  >
                    {errorMsg}
                  </div>
                ) : null}

                <div className="space-y-2">
                  {questions.map((q, idx) => {
                    const answered = isQuestionAnswered(q);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setCurrentIndex(idx);
                          setPhase("answering");
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] px-4 py-3 text-left text-sm hover:bg-[var(--bg-raised)]"
                      >
                        <span className="truncate pr-3 text-[var(--ink-primary)]">
                          {idx + 1}. {q.prompt}
                        </span>
                        <span
                          className={`shrink-0 text-xs font-medium ${
                            answered
                              ? "text-[var(--mastery-proficient)]"
                              : "text-[var(--mastery-critical)]"
                          }`}
                        >
                          {answered ? "Respondida" : "Em branco"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setPhase("answering")}
                    className="h-11 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
                  >
                    Voltar às questões
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitAll}
                    className="h-11 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    {submitting
                      ? "Enviando e corrigindo..."
                      : "Enviar respostas finais"}
                  </button>
                </div>
              </div>
            ) : null}

            {/* DONE PHASE */}
            {phase === "done" ? (
              <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-6 sm:p-8 space-y-5">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mastery-proficient-soft)] text-[var(--mastery-proficient)]">
                  <Check className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <div>
                  <h1 className="font-editorial text-2xl font-normal text-[var(--ink-primary)]">
                    Respostas enviadas
                  </h1>
                  <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                    Obrigado, {studentName}. Suas respostas foram registradas para o professor planejar as próximas aulas.
                  </p>
                </div>

                {assessment.allowStudentFeedback && finalScorePct !== null ? (
                  <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4">
                    <p className="text-xs text-[var(--ink-muted)]">
                      Desempenho preliminar
                    </p>
                    <p className="mt-1 font-mono-num text-3xl font-medium text-[var(--accent)]">
                      {formatPct(finalScorePct)}
                    </p>
                    {feedbackItems.length > 0 ? (
                      <div className="mt-4 space-y-2 border-t border-[var(--hairline)] pt-3">
                        {questions.map((q, idx) => {
                          const fb = feedbackItems.find(
                            (f) => f.questionId === q.id
                          );
                          if (!fb) return null;
                          return (
                            <div key={q.id} className="text-xs">
                              <div className="flex justify-between font-medium text-[var(--ink-primary)]">
                                <span>Questão {idx + 1}</span>
                                <span className="font-mono-num">
                                  {formatPct(fb.scorePct)}
                                </span>
                              </div>
                              {fb.feedback ? (
                                <p className="mt-0.5 text-[var(--ink-secondary)]">
                                  {fb.feedback}
                                </p>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </main>
    </div>
  );
}
