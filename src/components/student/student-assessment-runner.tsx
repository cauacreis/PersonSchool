"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { BrandMark } from "@/components/layout/app-header";
import { MathText } from "@/components/ui/math-text";
import { CardSkeleton, Skeleton } from "@/components/ui/skeleton";
import { ASSESSMENT_TYPE_LABELS, formatPct } from "@/lib/utils";
import type { AssessmentType, PublicQuestionPayload } from "@/types/domain";

interface AssessmentInfo {
  id: string;
  title: string;
  instructions: string;
  assessmentType: AssessmentType;
  allowStudentFeedback: boolean;
  allowRetakes?: boolean;
  maxAttempts?: number;
  twoStageDiagnostic?: boolean;
  antiCheatEnabled?: boolean;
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
  pendingManual?: boolean;
  feedback: string | null;
  improvementPoints?: string[];
  correctOptionIndex?: number | null;
  correctOptionLabel?: string | null;
  expectedAnswer?: string | null;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededIndices(length: number, seedKey: string): number[] {
  const arr = Array.from({ length }, (_, i) => i);
  let state = hashSeed(seedKey) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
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
  const [hasIpRecovery, setHasIpRecovery] = useState(false);

  // Session state
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [studentName, setStudentName] = useState("");
  const [externalId, setExternalId] = useState("");
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [currentStage, setCurrentStage] = useState<1 | 2>(1);
  const [attemptNumber, setAttemptNumber] = useState(1);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [phase, setPhase] = useState<
    "intro" | "answering" | "review" | "submitting" | "stage2_intro" | "done"
  >("intro");

  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">(
    "idle"
  );
  const [submitting, setSubmitting] = useState(false);
  const [submittingStep, setSubmittingStep] = useState(0);
  const [finalScorePct, setFinalScorePct] = useState<number | null>(null);
  const [finalized, setFinalized] = useState(true);
  const [canRetake, setCanRetake] = useState(false);
  const [improvementSummary, setImprovementSummary] = useState<string | null>(
    null
  );
  const [feedbackItems, setFeedbackItems] = useState<FeedbackItem[]>([]);
  const [stage1ScoreNotice, setStage1ScoreNotice] = useState<number | null>(
    null
  );

  // Anti-cheat telemetry
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [pasteAttemptCount, setPasteAttemptCount] = useState(0);
  const [antiCheatNotice, setAntiCheatNotice] = useState<string | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyResumePayload = useCallback(
    (resumeBody: Record<string, unknown>) => {
      const subId = resumeBody.submissionId as string;
      const tok = resumeBody.sessionToken as string;
      setSubmissionId(subId);
      setSessionToken(tok);
      setStudentName((resumeBody.studentName as string) || "");
      setCurrentStage(((resumeBody.currentStage as 1 | 2) || 1));
      setAttemptNumber((resumeBody.attemptNumber as number) || 1);
      setMaxAttempts((resumeBody.maxAttempts as number) || 1);

      if (
        Array.isArray(resumeBody.questions) &&
        resumeBody.questions.length > 0
      ) {
        setQuestions(resumeBody.questions as PublicQuestionPayload[]);
      }

      localStorage.setItem(
        storageKey,
        JSON.stringify({ submissionId: subId, sessionToken: tok })
      );

      const restored: Record<string, AnswerState> = {};
      for (const a of (resumeBody.answers as Array<{
        questionId: string;
        selectedOptionIndex: number | null;
        writtenAnswer: string | null;
      }>) || []) {
        restored[a.questionId] = {
          selectedOptionIndex:
            a.selectedOptionIndex !== undefined ? a.selectedOptionIndex : null,
          writtenAnswer: a.writtenAnswer || "",
        };
      }
      setAnswers(restored);

      if (resumeBody.status !== "in_progress") {
        setFinalScorePct((resumeBody.totalScorePct as number | null) ?? null);
        setFinalized(
          resumeBody.finalized !== undefined
            ? Boolean(resumeBody.finalized)
            : true
        );
        setCanRetake(Boolean(resumeBody.canRetake));
        setImprovementSummary(
          (resumeBody.improvementSummary as string | null) ?? null
        );
        setFeedbackItems((resumeBody.feedbackItems as FeedbackItem[]) || []);
        setPhase("done");
      } else {
        setCurrentIndex(0);
        setPhase("answering");
      }
    },
    [storageKey]
  );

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
        setHasIpRecovery(Boolean(body.hasIpRecoverySession));
        setMaxAttempts(body.assessment?.maxAttempts ?? 1);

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
                  applyResumePayload(resumeBody);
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
  }, [applyResumePayload, normalizedCode, storageKey]);

  // Anti-cheat: detect tab/window switches during answering/review
  useEffect(() => {
    if (
      !assessment?.antiCheatEnabled ||
      (phase !== "answering" && phase !== "review")
    ) {
      return;
    }

    function handleVisibility() {
      if (document.hidden) {
        setTabSwitchCount((c) => c + 1);
        setAntiCheatNotice(
          "Saída de aba detectada. Mantenha esta página aberta durante a atividade."
        );
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [assessment?.antiCheatEnabled, phase]);

  // Animated progress label during submission/grading
  useEffect(() => {
    if (phase !== "submitting") return;
    const t1 = setTimeout(() => setSubmittingStep(1), 650);
    const t2 = setTimeout(() => setSubmittingStep(2), 2000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [phase]);

  // Deterministic per-student question and option ordering when anti-cheat is enabled
  const orderedQuestions = useMemo(() => {
    if (!assessment?.antiCheatEnabled || !submissionId || questions.length <= 1) {
      return questions;
    }
    const order = seededIndices(
      questions.length,
      `${submissionId}:stage:${currentStage}`
    );
    return order.map((idx) => questions[idx]);
  }, [assessment?.antiCheatEnabled, currentStage, questions, submissionId]);

  const optionOrderByQuestionId = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const q of orderedQuestions) {
      if (q.questionType === "multiple_choice" && Array.isArray(q.options)) {
        if (assessment?.antiCheatEnabled && submissionId) {
          map.set(
            q.id,
            seededIndices(q.options.length, `${submissionId}:${q.id}`)
          );
        } else {
          map.set(
            q.id,
            q.options.map((_, i) => i)
          );
        }
      }
    }
    return map;
  }, [assessment?.antiCheatEnabled, orderedQuestions, submissionId]);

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
              tabSwitchCount,
              pasteAttemptCount,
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
    [pasteAttemptCount, sessionToken, submissionId, tabSwitchCount]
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

      if (body.resumed) {
        applyResumePayload(body);
        return;
      }

      setSubmissionId(body.submissionId);
      setSessionToken(body.sessionToken);
      setAttemptNumber(body.attemptNumber || 1);
      setMaxAttempts(body.maxAttempts || 1);
      setCurrentStage(1);
      setAnswers({});
      setCurrentIndex(0);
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

  async function handleResumeByIp() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/assessments/${normalizedCode}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeByIp: true }),
      });
      const body = await res.json();
      if (res.ok && body.resumed) {
        applyResumePayload(body);
      } else {
        setErrorMsg(
          "Digite seu nome completo para recuperar sua tentativa em andamento."
        );
      }
    } catch {
      setErrorMsg("Erro ao tentar recuperar sessão pelo dispositivo.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartRetake() {
    if (!studentName.trim()) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/assessments/${normalizedCode}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: studentName.trim(),
          externalIdentifier: externalId.trim() || null,
          startNewAttempt: true,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível iniciar nova tentativa.");
        return;
      }
      setSubmissionId(body.submissionId);
      setSessionToken(body.sessionToken);
      setAttemptNumber(body.attemptNumber || attemptNumber + 1);
      setMaxAttempts(body.maxAttempts || maxAttempts);
      setCurrentStage(1);
      setAnswers({});
      setCurrentIndex(0);
      setFeedbackItems([]);
      setFinalScorePct(null);
      setImprovementSummary(null);
      setTabSwitchCount(0);
      setPasteAttemptCount(0);
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          submissionId: body.submissionId,
          sessionToken: body.sessionToken,
        })
      );
      setPhase("answering");
    } catch {
      setErrorMsg("Erro ao iniciar nova tentativa.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinalizeEarly() {
    if (!submissionId || !sessionToken) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/public/submissions/${submissionId}/finalize`,
        {
          method: "POST",
          headers: { "X-Session-Token": sessionToken },
        }
      );
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível encerrar a tarefa.");
        return;
      }
      setFinalized(true);
      setCanRetake(false);
      setFinalScorePct(body.totalScorePct ?? finalScorePct);
      setImprovementSummary(body.improvementSummary ?? improvementSummary);
      setFeedbackItems(body.feedbackItems || []);
    } catch {
      setErrorMsg("Erro de rede ao encerrar tarefa.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleSelectOption(questionId: string, canonicalOptionIndex: number) {
    const nextState: AnswerState = {
      selectedOptionIndex: canonicalOptionIndex,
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

  function handleBlockedCopyOrPaste(e: React.ClipboardEvent | React.MouseEvent) {
    if (!assessment?.antiCheatEnabled) return;
    e.preventDefault();
    setPasteAttemptCount((c) => c + 1);
    setAntiCheatNotice(
      "Copiar e colar está bloqueado nesta avaliação para evitar cola ou uso de IA."
    );
  }

  async function handleSubmitAll() {
    if (!submissionId || !sessionToken) return;
    setErrorMsg(null);
    setSubmitting(true);
    setSubmittingStep(0);
    setPhase("submitting");
    if (debounceRef.current) clearTimeout(debounceRef.current);

    try {
      const payloadAnswers = orderedQuestions.map((q) => ({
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
          body: JSON.stringify({
            answers: payloadAnswers,
            tabSwitchCount,
            pasteAttemptCount,
          }),
        }
      );
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível enviar suas respostas.");
        setPhase("review");
        return;
      }

      if (body.stage === 2 && Array.isArray(body.stage2Questions)) {
        setCurrentStage(2);
        setStage1ScoreNotice(
          typeof body.stage1ScorePct === "number" ? body.stage1ScorePct : null
        );
        setQuestions(body.stage2Questions);
        setCurrentIndex(0);
        setPhase("stage2_intro");
        return;
      }

      setFinalScorePct(body.totalScorePct ?? null);
      setFinalized(
        body.finalized !== undefined ? Boolean(body.finalized) : true
      );
      setCanRetake(Boolean(body.canRetake));
      setAttemptNumber(body.attemptNumber || attemptNumber);
      setMaxAttempts(body.maxAttempts || maxAttempts);
      setImprovementSummary(body.improvementSummary ?? null);
      setFeedbackItems(body.feedbackItems || []);
      setPhase("done");
    } catch {
      setErrorMsg("Erro de rede ao enviar respostas.");
      setPhase("review");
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

  const answeredCount = orderedQuestions.filter(isQuestionAnswered).length;
  const activeQuestion = orderedQuestions[currentIndex] || null;
  const activeOptionOrder = activeQuestion
    ? optionOrderByQuestionId.get(activeQuestion.id) || []
    : [];

  const submittingMessages = [
    "Salvando suas respostas com segurança...",
    "Corrigindo questões e analisando seus raciocínios...",
    "Gerando orientações personalizadas do que melhorar...",
  ];

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <header className="border-b border-[var(--hairline)] bg-[var(--bg-card)]">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <Link href="/">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-3">
            {maxAttempts > 1 && phase !== "intro" ? (
              <span className="rounded-full border border-[var(--hairline)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono-num text-xs text-[var(--ink-secondary)]">
                Tentativa {attemptNumber}/{maxAttempts}
              </span>
            ) : null}
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">
              {normalizedCode}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8">
        {loading ? (
          <div className="space-y-4">
            <CardSkeleton lines={4} />
            <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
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

                <div className="mt-4 flex flex-wrap gap-2 text-xs text-[var(--ink-muted)]">
                  <span className="font-mono-num">
                    {questions.length} questões · Salvamento automático
                  </span>
                  {assessment.twoStageDiagnostic ? (
                    <span>· Avaliação em 2 etapas (2ª etapa individual)</span>
                  ) : null}
                  {assessment.allowRetakes ? (
                    <span>
                      · Até {assessment.maxAttempts ?? 3} tentativas (gabarito no final)
                    </span>
                  ) : null}
                </div>

                {hasIpRecovery ? (
                  <div className="mt-4 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-4 text-sm">
                    <p className="font-medium text-[var(--accent)]">
                      Você saiu da página sem finalizar?
                    </p>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      Encontramos uma tentativa em andamento neste dispositivo/rede. Clique abaixo ou digite o mesmo nome para continuar exatamente de onde parou.
                    </p>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleResumeByIp}
                      className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                    >
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Continuar tentativa anterior</span>
                    </button>
                  </div>
                ) : null}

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
                    {submitting ? "Preparando sua atividade..." : "Começar agora"}
                  </button>
                </form>
              </div>
            ) : null}

            {/* STAGE 2 INTRO */}
            {phase === "stage2_intro" ? (
              <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-6 sm:p-8 space-y-4">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Sparkles className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <h2 className="font-editorial text-2xl font-normal text-[var(--ink-primary)]">
                  Etapa 1 concluída — Etapa 2 personalizada
                </h2>
                <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                  Preparamos {orderedQuestions.length} questões exclusivas para você com base no seu desempenho inicial
                  {stage1ScoreNotice !== null
                    ? ` (${formatPct(stage1ScoreNotice)} na Etapa 1)`
                    : ""}
                  . Cada estudante recebe questões diferentes nesta etapa.
                </p>
                <button
                  type="button"
                  onClick={() => setPhase("answering")}
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  <span>Responder Etapa 2</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            ) : null}

            {/* SUBMITTING FAST PROGRESS */}
            {phase === "submitting" ? (
              <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-8 space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--accent)]">
                    Processando envio
                  </p>
                  <h2 className="font-editorial text-2xl font-normal text-[var(--ink-primary)]">
                    {submittingMessages[submittingStep]}
                  </h2>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-500"
                    style={{
                      width: `${submittingStep === 0 ? 35 : submittingStep === 1 ? 72 : 92}%`,
                    }}
                  />
                </div>
                <div className="space-y-2 pt-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>
            ) : null}

            {/* ANSWERING PHASE */}
            {phase === "answering" && activeQuestion ? (
              <div
                className={`space-y-4 ${
                  assessment.antiCheatEnabled ? "select-none" : ""
                }`}
                onCopy={handleBlockedCopyOrPaste}
                onCut={handleBlockedCopyOrPaste}
                onContextMenu={handleBlockedCopyOrPaste}
              >
                <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                  <span>
                    {studentName}
                    {assessment.twoStageDiagnostic
                      ? ` · Etapa ${currentStage} de 2`
                      : ""}
                  </span>
                  <span className="font-mono-num">
                    {saveStatus === "saving"
                      ? "Salvando..."
                      : saveStatus === "saved"
                        ? "Salvo"
                        : `${answeredCount}/${orderedQuestions.length} respondidas`}
                  </span>
                </div>

                {antiCheatNotice ? (
                  <div className="flex items-center gap-2 rounded-lg border border-[#E6D3B3] bg-[var(--mastery-developing-soft)] px-3 py-2 text-xs text-[var(--mastery-developing)]">
                    <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span>{antiCheatNotice}</span>
                  </div>
                ) : null}

                {/* Progress bar */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width] duration-200"
                    style={{
                      width: `${
                        orderedQuestions.length > 0
                          ? (answeredCount / orderedQuestions.length) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>

                {/* Quick question pills */}
                <div className="flex flex-wrap gap-1.5">
                  {orderedQuestions.map((q, idx) => {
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
                      Questão {currentIndex + 1} de {orderedQuestions.length}
                    </span>
                    {activeQuestion.topicTitle ? (
                      <span>{activeQuestion.topicTitle}</span>
                    ) : null}
                  </div>

                  <div className="mt-3 text-base leading-relaxed font-medium text-[var(--ink-primary)]">
                    <MathText text={activeQuestion.prompt} />
                  </div>

                  {activeQuestion.imageUrl ? (
                    <figure className="mt-4 overflow-hidden rounded-xl border border-[var(--hairline)] bg-white p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeQuestion.imageUrl}
                        alt={
                          activeQuestion.imageCaption ||
                          `Imagem de apoio da questão ${currentIndex + 1}`
                        }
                        referrerPolicy="no-referrer"
                        className="mx-auto max-h-72 w-auto rounded-lg object-contain"
                      />
                      {activeQuestion.imageCaption &&
                      !activeQuestion.imageCaption.startsWith(
                        "Sugestão de imagem:"
                      ) ? (
                        <figcaption className="mt-1.5 text-center text-xs text-[var(--ink-muted)]">
                          {activeQuestion.imageCaption}
                        </figcaption>
                      ) : null}
                    </figure>
                  ) : null}

                  {activeQuestion.questionType === "multiple_choice" &&
                  Array.isArray(activeQuestion.options) ? (
                    <div className="mt-5 space-y-2.5">
                      {activeOptionOrder.map((canonicalIdx, displayIdx) => {
                        const opt = activeQuestion.options?.[canonicalIdx];
                        if (!opt) return null;
                        const selected =
                          answers[activeQuestion.id]?.selectedOptionIndex ===
                          canonicalIdx;
                        return (
                          <button
                            key={canonicalIdx}
                            type="button"
                            onClick={() =>
                              handleSelectOption(activeQuestion.id, canonicalIdx)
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
                                String.fromCharCode(65 + displayIdx)
                              )}
                            </span>
                            <span>
                              <MathText text={opt.label} />
                            </span>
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
                        Escreva sua resposta e justificativa com suas próprias palavras
                      </label>
                      <textarea
                        id={`open-q-${activeQuestion.id}`}
                        rows={6}
                        value={answers[activeQuestion.id]?.writtenAnswer || ""}
                        onPaste={handleBlockedCopyOrPaste}
                        onDrop={handleBlockedCopyOrPaste}
                        onChange={(e) =>
                          handleChangeWritten(activeQuestion.id, e.target.value)
                        }
                        onBlur={(e) =>
                          void persistSingleAnswer(activeQuestion.id, {
                            selectedOptionIndex: null,
                            writtenAnswer: e.target.value,
                          })
                        }
                        className="ps-input mt-1.5 resize-y select-text"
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

                  {currentIndex < orderedQuestions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentIndex((i) =>
                          Math.min(orderedQuestions.length - 1, i + 1)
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
                    Você respondeu {answeredCount} de {orderedQuestions.length} questões.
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
                  {orderedQuestions.map((q, idx) => {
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
                          {idx + 1}. <MathText text={q.prompt} />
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
                      ? "Enviando..."
                      : currentStage === 1 && assessment.twoStageDiagnostic
                        ? "Enviar Etapa 1"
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

                {errorMsg ? (
                  <div
                    role="alert"
                    className="rounded-lg bg-[var(--mastery-critical-soft)] px-3 py-2 text-sm text-[var(--mastery-critical)]"
                  >
                    {errorMsg}
                  </div>
                ) : null}

                {assessment.allowStudentFeedback &&
                (finalScorePct !== null || feedbackItems.length > 0) ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs text-[var(--ink-muted)]">
                            {finalScorePct === null
                              ? "Aguardando correção manual do professor"
                              : finalized
                                ? "Desempenho final"
                                : `Resultado parcial (Tentativa ${attemptNumber} de ${maxAttempts})`}
                          </p>
                          <p className="mt-1 font-mono-num text-3xl font-medium text-[var(--accent)]">
                            {finalScorePct !== null
                              ? formatPct(finalScorePct)
                              : "Em revisão"}
                          </p>
                        </div>
                        {!finalized ? (
                          <span className="rounded-full bg-[var(--mastery-developing-soft)] px-3 py-1 text-xs font-medium text-[var(--mastery-developing)]">
                            Gabarito liberado apenas ao encerrar ou na última tentativa
                          </span>
                        ) : null}
                      </div>

                      {improvementSummary ? (
                        <div className="mt-4 rounded-lg border border-[var(--accent)]/25 bg-[var(--accent-soft)] p-3">
                          <p className="text-xs font-semibold text-[var(--accent)]">
                            Pontos que você precisa melhorar
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                            {improvementSummary}
                          </p>
                        </div>
                      ) : null}

                      {feedbackItems.length > 0 ? (
                        <div className="mt-4 space-y-3 border-t border-[var(--hairline)] pt-3">
                          {orderedQuestions.map((q, idx) => {
                            const fb = feedbackItems.find(
                              (f) => f.questionId === q.id
                            );
                            if (!fb) return null;
                            return (
                              <div
                                key={q.id}
                                className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-card)] p-3 text-xs space-y-1"
                              >
                                <div className="flex justify-between font-medium text-[var(--ink-primary)]">
                                  <span>Questão {idx + 1}</span>
                                  <span className="font-mono-num">
                                    {fb.pendingManual && fb.scorePct === null
                                      ? "Aguardando revisão"
                                      : formatPct(fb.scorePct)}
                                  </span>
                                </div>
                                {fb.feedback ? (
                                  <p className="text-[var(--ink-secondary)]">
                                    <MathText text={fb.feedback} />
                                  </p>
                                ) : null}
                                {fb.improvementPoints &&
                                fb.improvementPoints.length > 0 ? (
                                  <div className="pt-1">
                                    <span className="font-medium text-[var(--mastery-developing)]">
                                      Como melhorar:{" "}
                                    </span>
                                    <span className="text-[var(--ink-secondary)]">
                                      {fb.improvementPoints.join(" · ")}
                                    </span>
                                  </div>
                                ) : null}
                                {finalized && fb.correctOptionLabel ? (
                                  <p className="pt-1 font-medium text-[var(--mastery-proficient)]">
                                    Resposta correta:{" "}
                                    <MathText text={fb.correctOptionLabel} />
                                  </p>
                                ) : null}
                                {finalized && fb.expectedAnswer ? (
                                  <p className="pt-1 font-medium text-[var(--mastery-proficient)]">
                                    Resposta esperada:{" "}
                                    <MathText text={fb.expectedAnswer} />
                                  </p>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>

                    {canRetake && !finalized ? (
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={handleStartRetake}
                          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                        >
                          <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
                          <span>
                            Tentar novamente (Tentativa {attemptNumber + 1} de{" "}
                            {maxAttempts})
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={handleFinalizeEarly}
                          className="inline-flex h-11 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-60"
                        >
                          Encerrar tarefa e ver respostas
                        </button>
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
