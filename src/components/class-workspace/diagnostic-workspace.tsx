"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { MasteryBadge, SelectablePill } from "@/components/ui/mastery-margin";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { QrCodeBox } from "@/components/ui/qr-code-box";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import { MathText } from "@/components/ui/math-text";
import { FriendlyErrorAlert } from "@/components/ui/friendly-error-alert";
import { QuestionEditorCard } from "@/components/assessments/question-editor-card";
import {
  createBlankQuestion,
  duplicateQuestionInList,
  moveQuestionInList,
} from "@/lib/assessments/question-draft";
import { useCtrlZ } from "@/lib/hooks/use-ctrl-z";
import { fetchAiWithRetry } from "@/lib/ai/fetch-with-retry";
import { classifyMasteryBand } from "@/lib/analytics/mastery";
import { formatDateBR, formatPct } from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  ClassRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

interface DiagnosticWorkspaceProps {
  classRecord: ClassRecord;
  topics: TopicRecord[];
  diagnostic: AssessmentRecord | null;
  initialQuestions: AssessmentQuestionRecord[];
  submissions: SubmissionRecord[];
  students: StudentRecord[];
  answers: SubmissionAnswerRecord[];
}

export function DiagnosticWorkspace({
  classRecord,
  topics,
  diagnostic: initialDiagnostic,
  initialQuestions,
  submissions: initialSubmissions,
  students,
  answers: initialAnswers,
}: DiagnosticWorkspaceProps) {
  const router = useRouter();
  const [diagnostic, setDiagnostic] = useState(initialDiagnostic);
  const [questions, setQuestions] = useState(initialQuestions);
  const [submissions, setSubmissions] = useState(initialSubmissions);
  const [answers, setAnswers] = useState(initialAnswers);

  const [tab, setTab] = useState<"editor" | "preview" | "submissions">("editor");
  const [title, setTitle] = useState(initialDiagnostic?.title || "");
  const [instructions, setInstructions] = useState(
    initialDiagnostic?.instructions || ""
  );
  const [allowFeedback, setAllowFeedback] = useState(
    initialDiagnostic?.allow_student_feedback ?? true
  );
  const [twoStageDiagnostic, setTwoStageDiagnostic] = useState(
    initialDiagnostic?.two_stage_diagnostic ?? true
  );
  const [antiCheatEnabled, setAntiCheatEnabled] = useState(
    initialDiagnostic?.anti_cheat_enabled ?? true
  );

  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [refinePrompt, setRefinePrompt] = useState("");
  const [questionCount, setQuestionCount] = useState(10);
  const [deleteDiagOpen, setDeleteDiagOpen] = useState(false);
  const [undoStack, setUndoStack] = useState<
    { label: string; questions: AssessmentQuestionRecord[] }[]
  >([]);

  function pushQuestionUndo(label: string) {
    const snapshot = questions.map((q) => ({
      ...q,
      options: q.options ? q.options.map((o) => ({ ...o })) : null,
      rubric: q.rubric
        ? {
            ...q.rubric,
            commonMisconceptions: [...(q.rubric.commonMisconceptions || [])],
          }
        : null,
    }));
    setUndoStack((prev) => [...prev.slice(-14), { label, questions: snapshot }]);
  }

  function handleUndoQuestions() {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setQuestions(last.questions);
      setNoticeMsg(`Ação desfeita: ${last.label}.`);
      return prev.slice(0, -1);
    });
  }

  useCtrlZ(
    tab === "editor" && !deleteDiagOpen && undoStack.length > 0,
    handleUndoQuestions
  );

  // Submission review modal state
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<
    string | null
  >(null);
  const [overrideDrafts, setOverrideDrafts] = useState<
    Record<string, { score: string; note: string }>
  >({});

  const studentById = new Map(students.map((s) => [s.id, s]));
  const topicById = new Map(topics.map((t) => [t.id, t]));

  async function handleGenerateDiagnostic() {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyMsg("Gerando questionário diagnóstico com base na ementa...");
    try {
      const { ok, data: body } = await fetchAiWithRetry<{
        assessment?: AssessmentRecord;
        questions?: AssessmentQuestionRecord[];
      }>({
        url: `/api/classes/${classRecord.id}/diagnostic/generate`,
        body: {
          questionCount,
          publishImmediately: true,
          twoStageDiagnostic,
          antiCheatEnabled,
        },
        onRetryStatus: (attempt, max) =>
          setBusyMsg(
            `Servidores ocupados — tentando gerar novamente automaticamente (${attempt}/${max})...`
          ),
      });
      if (!ok || !body.assessment) {
        setErrorMsg(body.error || "Não foi possível gerar o diagnóstico.");
        return;
      }
      setDiagnostic(body.assessment);
      setTitle(body.assessment.title);
      setInstructions(body.assessment.instructions);
      setAllowFeedback(body.assessment.allow_student_feedback);
      setTwoStageDiagnostic(Boolean(body.assessment.two_stage_diagnostic));
      setAntiCheatEnabled(body.assessment.anti_cheat_enabled ?? true);
      setQuestions(body.questions || []);
      setNoticeMsg("Diagnóstico gerado e aberto para os alunos.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleToggleStatus() {
    if (!diagnostic) return;
    const nextOpen = diagnostic.status !== "open";
    setBusyMsg("Atualizando status do questionário...");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/assessments/${diagnostic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPublished: nextOpen,
          status: nextOpen ? "open" : "closed",
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível atualizar status.");
        return;
      }
      setDiagnostic(body.assessment);
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleSaveAll() {
    if (!diagnostic) return;
    setBusyMsg("Salvando alterações do diagnóstico...");
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const metaRes = await fetch(`/api/assessments/${diagnostic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          instructions,
          allowStudentFeedback: allowFeedback,
          twoStageDiagnostic,
          antiCheatEnabled,
        }),
      });
      if (!metaRes.ok) {
        const err = await metaRes.json().catch(() => ({}));
        setErrorMsg(err.error || "Erro ao salvar cabeçalho.");
        return;
      }
      const metaBody = await metaRes.json();
      setDiagnostic(metaBody.assessment);

      const qRes = await fetch(`/api/assessments/${diagnostic.id}/questions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questions: questions.map((q) => ({
            id: q.id,
            topicId: q.topic_id,
            questionType: q.question_type,
            bloomLevel: q.bloom_level,
            prompt: q.prompt,
            options: q.options,
            correctOptionIndex: q.correct_option_index,
            expectedAnswer: q.expected_answer,
            rubric: q.rubric,
            imageUrl: q.image_url ?? null,
            imageCaption: q.image_caption ?? null,
            points: Number(q.points) || 1,
          })),
        }),
      });
      const qBody = await qRes.json();
      if (!qRes.ok) {
        setErrorMsg(qBody.error || "Erro ao salvar questões.");
        return;
      }
      setQuestions(qBody.questions || []);
      setNoticeMsg("Alterações salvas com sucesso.");
      router.refresh();
    } catch {
      setErrorMsg("Falha ao salvar diagnóstico.");
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleRefineWithAI(e: React.FormEvent) {
    e.preventDefault();
    if (!diagnostic || refinePrompt.trim().length < 4) return;
    setBusyMsg("Aplicando ajuste solicitado via IA...");
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/ai/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: classRecord.id,
          targetType: "diagnostic",
          targetId: diagnostic.id,
          instruction: refinePrompt.trim(),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível aplicar o ajuste.");
        return;
      }
      setDiagnostic(body.assessment);
      setTitle(body.assessment.title);
      setInstructions(body.assessment.instructions);
      setQuestions(body.questions || []);
      setRefinePrompt("");
      setNoticeMsg(body.summaryOfChanges || "Diagnóstico atualizado.");
      router.refresh();
    } catch {
      setErrorMsg("Erro ao refinar diagnóstico.");
    } finally {
      setBusyMsg(null);
    }
  }

  function addQuestion(type: "multiple_choice" | "open_ended") {
    if (!diagnostic) return;
    pushQuestionUndo("questão adicionada");
    setQuestions((prev) => [
      ...prev,
      createBlankQuestion({
        assessmentId: diagnostic.id,
        topicId: topics[0]?.id ?? null,
        orderIndex: prev.length,
        questionType: type,
      }),
    ]);
  }

  function updateQuestion(
    id: string,
    patch: Partial<AssessmentQuestionRecord>
  ) {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...patch } : q))
    );
  }

  function removeQuestion(id: string) {
    const idx = questions.findIndex((q) => q.id === id);
    pushQuestionUndo(`Questão ${idx >= 0 ? idx + 1 : ""} removida`);
    setNoticeMsg("Questão removida. Clique em Desfazer (ou Ctrl+Z) para voltar.");
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  }

  function moveQuestion(id: string, direction: -1 | 1) {
    pushQuestionUndo("ordem das questões");
    setQuestions((prev) => moveQuestionInList(prev, id, direction));
  }

  function duplicateQuestion(id: string) {
    pushQuestionUndo("questão duplicada");
    setQuestions((prev) => duplicateQuestionInList(prev, id));
  }

  async function handleDeleteDiagnostic() {
    if (!diagnostic) return;
    setBusyMsg("Excluindo diagnóstico...");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/assessments/${diagnostic.id}`, {
        method: "DELETE",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível excluir o diagnóstico.");
        return;
      }
      setDiagnostic(null);
      setQuestions([]);
      setSubmissions([]);
      setAnswers([]);
      setTitle("");
      setInstructions("");
      setDeleteDiagOpen(false);
      setNoticeMsg("Diagnóstico excluído. Você já pode gerar um novo.");
      router.refresh();
    } catch {
      setErrorMsg("Falha de conexão ao excluir o diagnóstico.");
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleSaveOverride(submissionId: string, answerId: string) {
    const draft = overrideDrafts[answerId];
    if (!draft) return;
    const parsedScore =
      draft.score.trim() === "" ? null : Number(draft.score);
    if (
      parsedScore !== null &&
      (Number.isNaN(parsedScore) || parsedScore < 0 || parsedScore > 100)
    ) {
      setErrorMsg("Informe uma nota válida entre 0 e 100.");
      return;
    }

    setBusyMsg("Salvando nota ajustada...");
    try {
      const res = await fetch(
        `/api/submissions/${submissionId}/answers/${answerId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teacherOverrideScore: parsedScore,
            teacherOverrideNote: draft.note.trim() || null,
          }),
        }
      );
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível salvar revisão.");
        return;
      }

      setAnswers((prev) =>
        prev.map((a) => (a.id === answerId ? body.answer : a))
      );
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === submissionId
            ? { ...s, total_score_pct: body.totalScorePct, status: "graded" }
            : s
        )
      );
      setNoticeMsg("Nota atualizada e recalculada no Mapa de Lacunas.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleRegrade(submissionId: string) {
    setBusyMsg("Reprocessando correção das respostas dissertativas...");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/submissions/${submissionId}/regrade`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Erro ao reprocessar correção.");
        return;
      }
      setSubmissions((prev) =>
        prev.map((s) => (s.id === submissionId ? body.submission : s))
      );
      const updatedMap = new Map(
        (body.answers as SubmissionAnswerRecord[]).map((a) => [a.id, a])
      );
      setAnswers((prev) => prev.map((a) => updatedMap.get(a.id) ?? a));
      setNoticeMsg("Correção atualizada.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  if (!diagnostic) {
    return (
      <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-8">
        <h2 className="font-editorial text-2xl text-[var(--ink-primary)]">
          Gerar questionário diagnóstico inicial
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
          Esta turma ainda não possui avaliação diagnóstica. Gere questões objetivas e dissertativas para mapear o nível da sala antes de montar o plano de aulas.
        </p>

        {errorMsg ? (
          <div className="mt-4">
            <FriendlyErrorAlert
              message={errorMsg}
              onRetry={handleGenerateDiagnostic}
            />
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <SelectablePill
            selected={twoStageDiagnostic}
            label="Diagnóstico em 2 etapas (1ª padrão + 2ª individual para evitar cola)"
            onClick={() => setTwoStageDiagnostic((v) => !v)}
          />
          <SelectablePill
            selected={antiCheatEnabled}
            label="Modo anti-cola (embaralhar e bloquear copiar/colar)"
            onClick={() => setAntiCheatEnabled((v) => !v)}
          />
        </div>

        <div className="mt-6 flex flex-wrap items-end gap-4">
          <div>
            <label
              htmlFor="diag-q-count"
              className="block text-xs font-medium text-[var(--ink-muted)]"
            >
              Quantidade de questões
            </label>
            <input
              id="diag-q-count"
              type="number"
              min={4}
              max={20}
              value={questionCount}
              onChange={(e) =>
                setQuestionCount(
                  Math.max(4, Math.min(20, Number(e.target.value) || 10))
                )
              }
              className="ps-input mt-1 w-28 font-mono-num"
            />
          </div>
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleGenerateDiagnostic}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {busyMsg ? busyMsg : "Gerar diagnóstico agora"}
          </button>
        </div>
      </div>
    );
  }

  const selectedSubmission = selectedSubmissionId
    ? submissions.find((s) => s.id === selectedSubmissionId) || null
    : null;
  const selectedSubmissionAnswers = selectedSubmission
    ? answers.filter((a) => a.submission_id === selectedSubmission.id)
    : [];

  return (
    <div className="space-y-6">
      {errorMsg ? (
        <FriendlyErrorAlert message={errorMsg} />
      ) : null}

      {noticeMsg || busyMsg ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--ink-primary)]"
        >
          <span>{busyMsg || noticeMsg}</span>
          {!busyMsg && undoStack.length > 0 && tab === "editor" ? (
            <button
              type="button"
              onClick={handleUndoQuestions}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
            >
              <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Desfazer (Ctrl+Z)</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Publication + Share Card */}
      <section className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-editorial text-2xl font-normal text-[var(--ink-primary)]">
              {diagnostic.title}
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              {submissions.length} respostas enviadas · {questions.length} questões
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SelectablePill
              selected={diagnostic.status === "open"}
              label={
                diagnostic.status === "open"
                  ? "Aberto para os alunos"
                  : "Fechado para respostas"
              }
              onClick={handleToggleStatus}
              disabled={Boolean(busyMsg)}
            />
            <Link
              href={`/print/assessment/${diagnostic.id}`}
              target="_blank"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
            >
              <Printer className="h-4 w-4" strokeWidth={1.5} />
              <span>Imprimir / PDF</span>
            </Link>
            <a
              href={`/api/export/docx/assessment/${diagnostic.id}?mode=student`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
            >
              <Download className="h-4 w-4" strokeWidth={1.5} />
              <span>Aluno .docx</span>
            </a>
            <a
              href={`/api/export/docx/assessment/${diagnostic.id}?mode=teacher`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
            >
              <Download className="h-4 w-4" strokeWidth={1.5} />
              <span>Prof. .docx</span>
            </a>
            <Link
              href={`/turmas/${classRecord.id}/lacunas`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              <span>Ver Dificuldades da Turma</span>
            </Link>
            <button
              type="button"
              onClick={() => setDeleteDiagOpen(true)}
              disabled={Boolean(busyMsg)}
              aria-label="Excluir diagnóstico"
              title="Excluir diagnóstico"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)] disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
              <span>Excluir</span>
            </button>
          </div>
        </div>

        <div className="mt-5">
          <QrCodeBox shareCode={diagnostic.share_code} />
        </div>
      </section>

      {/* AI Refine Box */}
      {submissions.length > 0 ? (
        <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] px-4 py-3 text-xs text-[var(--ink-secondary)]">
          Este diagnóstico já possui respostas de alunos registradas. Para preservar o histórico e o Mapa de Lacunas, utilize o editor manual abaixo ou crie uma nova avaliação na aba Avaliações.
        </div>
      ) : (
        <form
          onSubmit={handleRefineWithAI}
          className="flex flex-col gap-3 rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-4 sm:flex-row sm:items-center"
        >
          <input
            type="text"
            value={refinePrompt}
            onChange={(e) => setRefinePrompt(e.target.value)}
            placeholder="Pedir ajuste à IA no diagnóstico (ex: substitua a questão 3 por outra sobre regra de sinais)"
            className="ps-input flex-1"
          />
          <button
            type="submit"
            disabled={
              Boolean(busyMsg) ||
              refinePrompt.trim().length < 4 ||
              submissions.length > 0
            }
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-50"
          >
            Refinar com IA
          </button>
        </form>
      )}

      {/* Sub-view tabs */}
      <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
        <div
          role="tablist"
          aria-label="Gerenciar diagnóstico"
          className="flex items-center gap-6 overflow-x-auto border-b border-[var(--hairline)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "editor"}
            onClick={() => setTab("editor")}
            className="ps-nav-tab shrink-0 pb-3 text-sm text-[var(--ink-secondary)]"
          >
            Editor de questões ({questions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "preview"}
            onClick={() => setTab("preview")}
            className="ps-nav-tab shrink-0 pb-3 text-sm text-[var(--ink-secondary)]"
          >
            Prévia do aluno
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "submissions"}
            onClick={() => setTab("submissions")}
            className="ps-nav-tab shrink-0 pb-3 text-sm text-[var(--ink-secondary)]"
          >
            Respostas recebidas ({submissions.length})
          </button>
        </div>

        {/* EDITOR TAB */}
        {tab === "editor" ? (
          <div className="mt-6 space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="diag-title"
                  className="block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Título do questionário
                </label>
                <input
                  id="diag-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="ps-input mt-1"
                />
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <SelectablePill
                  selected={allowFeedback}
                  label="Mostrar nota ao aluno após envio"
                  onClick={() => setAllowFeedback((v) => !v)}
                />
                <SelectablePill
                  selected={twoStageDiagnostic}
                  label="2 etapas (2ª individual)"
                  onClick={() => setTwoStageDiagnostic((v) => !v)}
                />
                <SelectablePill
                  selected={antiCheatEnabled}
                  label="Anti-cola"
                  onClick={() => setAntiCheatEnabled((v) => !v)}
                />
              </div>
              <div className="md:col-span-2">
                <label
                  htmlFor="diag-instructions"
                  className="block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Instruções iniciais
                </label>
                <textarea
                  id="diag-instructions"
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="ps-input mt-1"
                />
              </div>
            </div>

            <div className="space-y-4">
              {questions.map((q, idx) => (
                <QuestionEditorCard
                  key={q.id}
                  question={q}
                  index={idx}
                  totalCount={questions.length}
                  topics={topics}
                  subject={classRecord.subject}
                  educationLevel={classRecord.education_level}
                  onUpdate={(patch) => updateQuestion(q.id, patch)}
                  onMove={(dir) => moveQuestion(q.id, dir)}
                  onDuplicate={() => duplicateQuestion(q.id)}
                  onRemove={() => removeQuestion(q.id)}
                  onBeforeReplace={(label) => pushQuestionUndo(label)}
                  onError={setErrorMsg}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addQuestion("multiple_choice")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Adicionar objetiva</span>
                </button>
                <button
                  type="button"
                  onClick={() => addQuestion("open_ended")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Adicionar dissertativa</span>
                </button>
                {undoStack.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleUndoQuestions}
                    title="Voltar atrás (Ctrl+Z)"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Desfazer (Ctrl+Z)</span>
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                disabled={Boolean(busyMsg)}
                onClick={handleSaveAll}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                <Save className="h-4 w-4" strokeWidth={1.5} />
                <span>Salvar alterações</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* PREVIEW TAB */}
        {tab === "preview" ? (
          <div className="mt-6 rounded-xl border border-[var(--hairline)] bg-[var(--bg-page)] p-6">
            <h3 className="font-editorial text-xl text-[var(--ink-primary)]">
              {title}
            </h3>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              {instructions}
            </p>
            <div className="mt-5 space-y-4">
              {questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
                >
                  <p className="text-sm font-medium text-[var(--ink-primary)]">
                    {idx + 1}. <MathText text={q.prompt} />
                  </p>
                  {q.image_url ? (
                    <div className="mt-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={q.image_url}
                        alt={q.image_caption || `Imagem da questão ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="max-h-56 rounded-lg border border-[var(--hairline)] object-contain"
                      />
                    </div>
                  ) : null}
                  {q.question_type === "multiple_choice" &&
                  Array.isArray(q.options) ? (
                    <div className="mt-3 space-y-2">
                      {q.options.map((opt, oIdx) => (
                        <div
                          key={oIdx}
                          className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--ink-secondary)]"
                        >
                          {String.fromCharCode(65 + oIdx)}){" "}
                          <MathText text={opt.label} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 h-20 rounded-lg border border-dashed border-[var(--hairline-strong)] bg-[var(--bg-card)] p-3 text-xs text-[var(--ink-muted)]">
                      Área de resposta escrita do aluno
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* SUBMISSIONS TAB */}
        {tab === "submissions" ? (
          <div className="mt-6">
            {submissions.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--ink-muted)]">
                Nenhum aluno enviou resposta ainda. Compartilhe o QR Code acima para começar.
              </p>
            ) : (
              <ResponsiveTable
                caption="Respostas enviadas no diagnóstico"
                columns={["Aluno", "Status", "Nota", "Enviado em", "Ações"]}
              >
                {submissions.map((sub) => {
                  const student = studentById.get(sub.student_id);
                  const band =
                    sub.total_score_pct === null
                      ? "unmeasured"
                      : classifyMasteryBand(Number(sub.total_score_pct));

                  return (
                    <tr key={sub.id}>
                      <th scope="row">
                        <div>{student?.display_name || "Aluno"}</div>
                        {student?.external_identifier ? (
                          <div className="text-xs font-normal text-[var(--ink-muted)]">
                            {student.external_identifier}
                          </div>
                        ) : null}
                        {(sub.tab_switch_count ?? 0) > 0 ||
                        (sub.paste_attempt_count ?? 0) > 0 ? (
                          <div className="mt-0.5 text-[11px] font-normal text-[var(--mastery-developing)]">
                            Alertas: {sub.tab_switch_count ?? 0} troca(s) de aba ·{" "}
                            {sub.paste_attempt_count ?? 0} tentativa(s) de colar
                          </div>
                        ) : null}
                      </th>
                      <td>
                        <MasteryBadge
                          band={band}
                          scorePct={
                            sub.total_score_pct !== null
                              ? Number(sub.total_score_pct)
                              : null
                          }
                        />
                      </td>
                      <td className="font-mono-num">
                        {formatPct(
                          sub.total_score_pct !== null
                            ? Number(sub.total_score_pct)
                            : null
                        )}
                      </td>
                      <td className="font-mono-num text-xs text-[var(--ink-muted)]">
                        {formatDateBR(sub.submitted_at || sub.started_at)}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const drafts: Record<
                                string,
                                { score: string; note: string }
                              > = {};
                              answers
                                .filter((a) => a.submission_id === sub.id)
                                .forEach((a) => {
                                  const effective =
                                    a.teacher_override_score ?? a.score_pct;
                                  drafts[a.id] = {
                                    score:
                                      effective !== null &&
                                      effective !== undefined
                                        ? String(effective)
                                        : "",
                                    note: a.teacher_override_note || "",
                                  };
                                });
                              setOverrideDrafts(drafts);
                              setSelectedSubmissionId(sub.id);
                            }}
                            className="rounded-md border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                          >
                            Ver e ajustar notas
                          </button>
                          {sub.status !== "graded" ? (
                            <button
                              type="button"
                              onClick={() => handleRegrade(sub.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--hairline)] px-2 py-1 text-xs text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                            >
                              <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
                              <span>Corrigir com IA</span>
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </ResponsiveTable>
            )}
          </div>
        ) : null}
      </div>

      {/* Submission detail & manual override modal */}
      <ModalDialog
        open={Boolean(selectedSubmission)}
        onClose={() => setSelectedSubmissionId(null)}
        title={
          selectedSubmission
            ? `Respostas de ${
                studentById.get(selectedSubmission.student_id)?.display_name ||
                "Aluno"
              }`
            : "Respostas"
        }
        description="Revise a correção automática e ajuste manualmente qualquer nota quando necessário."
        size="lg"
      >
        {selectedSubmission ? (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
            {questions.map((q, idx) => {
              const ans = selectedSubmissionAnswers.find(
                (a) => a.question_id === q.id
              );
              const draft = ans ? overrideDrafts[ans.id] : undefined;
              const topic = q.topic_id ? topicById.get(q.topic_id) : null;

              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                    <span>
                      Questão {idx + 1}
                      {topic ? ` · ${topic.title}` : ""}
                    </span>
                    <span className="font-mono-num">
                      Nota atual:{" "}
                      {formatPct(
                        ans
                          ? (ans.teacher_override_score ?? ans.score_pct)
                          : null
                      )}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-[var(--ink-primary)]">
                    <MathText text={q.prompt} />
                  </p>

                  {q.question_type === "multiple_choice" ? (
                    <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                      Marcação:{" "}
                      {ans?.selected_option_index !== null &&
                      ans?.selected_option_index !== undefined &&
                      Array.isArray(q.options)
                        ? `${String.fromCharCode(65 + ans.selected_option_index)}) ${
                            q.options[ans.selected_option_index]?.label || ""
                          }`
                        : "Não respondida"}
                    </p>
                  ) : (
                    <div className="mt-2 rounded-lg bg-[var(--bg-page)] p-3 text-sm text-[var(--ink-primary)]">
                      {ans?.written_answer || "(Em branco)"}
                    </div>
                  )}

                  {ans?.ai_feedback ? (
                    <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                      Feedback: {ans.ai_feedback}
                    </p>
                  ) : null}

                  {ans && draft ? (
                    <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-[var(--hairline)] pt-3">
                      <div>
                        <label className="block text-[11px] text-[var(--ink-muted)]">
                          Sobrescrever nota (0-100)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={draft.score}
                          onChange={(e) =>
                            setOverrideDrafts((prev) => ({
                              ...prev,
                              [ans.id]: { ...draft, score: e.target.value },
                            }))
                          }
                          className="ps-input mt-0.5 w-28 py-1 font-mono-num text-xs"
                        />
                      </div>
                      <div className="flex-1 min-w-[180px]">
                        <label className="block text-[11px] text-[var(--ink-muted)]">
                          Observação do professor
                        </label>
                        <input
                          type="text"
                          value={draft.note}
                          onChange={(e) =>
                            setOverrideDrafts((prev) => ({
                              ...prev,
                              [ans.id]: { ...draft, note: e.target.value },
                            }))
                          }
                          className="ps-input mt-0.5 py-1 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveOverride(selectedSubmission.id, ans.id)
                        }
                        className="inline-flex h-8 items-center rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                      >
                        Aplicar nota
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </ModalDialog>

      {/* Delete Diagnostic Modal */}
      <ModalDialog
        open={deleteDiagOpen}
        onClose={() => !busyMsg && setDeleteDiagOpen(false)}
        title="Excluir diagnóstico"
        description={
          submissions.length > 0
            ? `Este diagnóstico já possui ${submissions.length} resposta(s) enviada(s). Excluir removerá todas as questões e entregas vinculadas para que você possa criar um novo.`
            : "Tem certeza que deseja excluir este diagnóstico? Você poderá gerar outro em seguida."
        }
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={Boolean(busyMsg)}
            onClick={() => setDeleteDiagOpen(false)}
            className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleDeleteDiagnostic}
            className="h-9 rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            Confirmar exclusão
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
