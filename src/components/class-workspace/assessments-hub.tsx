"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ClipboardCheck,
  Copy,
  Download,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { MasteryBadge, SelectablePill } from "@/components/ui/mastery-margin";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { QrCodeBox } from "@/components/ui/qr-code-box";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import { FriendlyErrorAlert } from "@/components/ui/friendly-error-alert";
import { QuestionEditorCard } from "@/components/assessments/question-editor-card";
import { SubmissionReviewModal } from "@/components/assessments/submission-review-modal";
import {
  regradeSubmissionClient,
  saveSubmissionAnswerGradeClient,
} from "@/lib/assessments/grade-client";
import { classifyMasteryBand } from "@/lib/analytics/mastery";
import {
  createBlankQuestion,
  duplicateQuestionInList,
  moveQuestionInList,
} from "@/lib/assessments/question-draft";
import { useCtrlZ } from "@/lib/hooks/use-ctrl-z";
import { fetchAiWithRetry } from "@/lib/ai/fetch-with-retry";
import {
  ASSESSMENT_TYPE_LABELS,
  downloadTextFile,
  formatDateBR,
  formatPct,
} from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  AssessmentType,
  ClassRecord,
  LessonRecord,
  MasteryReport,
  RoadmapUnitRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

interface AssessmentsHubProps {
  classRecord: ClassRecord;
  topics: TopicRecord[];
  units: RoadmapUnitRecord[];
  lessons: LessonRecord[];
  initialAssessments: AssessmentRecord[];
  initialQuestions: AssessmentQuestionRecord[];
  initialSubmissions: SubmissionRecord[];
  initialAnswers: SubmissionAnswerRecord[];
  students: StudentRecord[];
  mastery: MasteryReport;
}

function assessmentToMarkdown(
  assessment: AssessmentRecord,
  questions: AssessmentQuestionRecord[]
): string {
  const lines = [
    `# ${assessment.title}`,
    `Tipo: ${ASSESSMENT_TYPE_LABELS[assessment.assessment_type]}`,
    "",
    assessment.instructions,
    "",
    "## Questões",
    "",
  ];
  questions.forEach((q, idx) => {
    lines.push(`### Questão ${idx + 1} (${q.points} pt)`);
    lines.push(q.prompt);
    if (q.question_type === "multiple_choice" && Array.isArray(q.options)) {
      q.options.forEach((o, oIdx) => {
        const mark = q.correct_option_index === oIdx ? " [CORRETA]" : "";
        lines.push(`- ${String.fromCharCode(65 + oIdx)}) ${o.label}${mark}`);
      });
    } else {
      lines.push(`- Resposta esperada: ${q.expected_answer || ""}`);
      if (q.rubric) {
        lines.push(`- Rubrica excelente: ${q.rubric.excellent}`);
      }
    }
    lines.push("");
  });
  return lines.join("\n");
}

export function AssessmentsHub({
  classRecord,
  topics,
  units,
  lessons,
  initialAssessments,
  initialQuestions,
  initialSubmissions,
  initialAnswers,
  students,
  mastery,
}: AssessmentsHubProps) {
  const router = useRouter();
  const [assessments, setAssessments] = useState(initialAssessments);
  const [questions, setQuestions] = useState(initialQuestions);
  const [submissions, setSubmissions] = useState(initialSubmissions);
  const [answers, setAnswers] = useState(initialAnswers);

  // Submissions & manual grading state
  const [submissionsAssessment, setSubmissionsAssessment] =
    useState<AssessmentRecord | null>(null);
  const [submissionsFilter, setSubmissionsFilter] = useState<
    "all" | "pending"
  >("all");
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<
    string | null
  >(null);

  // Generator state
  const [genOpen, setGenOpen] = useState(false);
  const [genType, setGenType] = useState<"homework" | "exam" | "review">(
    "homework"
  );
  const [genTitleHint, setGenTitleHint] = useState("");
  const [genCount, setGenCount] = useState(6);
  const [genUnitId, setGenUnitId] = useState("");
  const [genLessonId, setGenLessonId] = useState("");
  const [genTopicIds, setGenTopicIds] = useState<string[]>(() =>
    mastery.topicMasteries
      .filter((t) => t.band === "critical" || t.band === "developing")
      .map((t) => t.topicId)
  );
  const [genPublish, setGenPublish] = useState(true);
  const [genAllowRetakes, setGenAllowRetakes] = useState(true);
  const [genAntiCheat, setGenAntiCheat] = useState(true);
  const [genAvoidExisting, setGenAvoidExisting] = useState(true);

  // Active modals
  const [qrAssessment, setQrAssessment] = useState<AssessmentRecord | null>(
    null
  );
  const [editAssessment, setEditAssessment] =
    useState<AssessmentRecord | null>(null);
  const [editQuestions, setEditQuestions] = useState<
    AssessmentQuestionRecord[]
  >([]);
  const [editUndoStack, setEditUndoStack] = useState<
    { label: string; questions: AssessmentQuestionRecord[] }[]
  >([]);
  const [editUndoNote, setEditUndoNote] = useState<string | null>(null);
  const [refineText, setRefineText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AssessmentRecord | null>(
    null
  );

  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  function pushEditUndo(label: string) {
    const snapshot = editQuestions.map((q) => ({
      ...q,
      options: q.options ? q.options.map((o) => ({ ...o })) : null,
      rubric: q.rubric
        ? {
            ...q.rubric,
            commonMisconceptions: [...(q.rubric.commonMisconceptions || [])],
          }
        : null,
    }));
    setEditUndoStack((prev) => [
      ...prev.slice(-14),
      { label, questions: snapshot },
    ]);
    setEditUndoNote(label);
  }

  function handleUndoEditQuestions() {
    setEditUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setEditQuestions(last.questions);
      setEditUndoNote(`Desfeito: ${last.label}`);
      return prev.slice(0, -1);
    });
  }

  useCtrlZ(
    Boolean(editAssessment) && editUndoStack.length > 0,
    handleUndoEditQuestions
  );

  const studentMap = new Map(students.map((s) => [s.id, s]));

  function toggleGenTopic(topicId: string) {
    setGenTopicIds((prev) =>
      prev.includes(topicId)
        ? prev.filter((id) => id !== topicId)
        : [...prev, topicId]
    );
  }

  async function handleGenerateAssessment(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyMsg("Gerando avaliação direcionada às dificuldades da turma...");
    try {
      const { ok, data: body } = await fetchAiWithRetry<{
        assessment?: AssessmentRecord;
        questions?: AssessmentQuestionRecord[];
      }>({
        url: `/api/classes/${classRecord.id}/assessments/generate`,
        body: {
          assessmentType: genType,
          titleHint: genTitleHint.trim() || undefined,
          questionCount: genCount,
          unitId: genUnitId || null,
          lessonId: genLessonId || null,
          topicIds: genTopicIds,
          publishImmediately: genPublish,
          allowRetakes: genType === "homework" ? genAllowRetakes : false,
          maxAttempts: 3,
          antiCheatEnabled: genAntiCheat,
          avoidExistingQuestions: genAvoidExisting,
        },
        onRetryStatus: (attempt, max) =>
          setBusyMsg(
            `Servidores ocupados — tentando gerar novamente automaticamente (${attempt}/${max})...`
          ),
      });
      if (!ok || !body.assessment) {
        setErrorMsg(body.error || "Não foi possível gerar a avaliação.");
        return;
      }

      setAssessments((prev) => [...prev, body.assessment!]);
      setQuestions((prev) => [...prev, ...(body.questions || [])]);
      setGenOpen(false);
      setGenTitleHint("");
      setNoticeMsg(`"${body.assessment.title}" criada.`);
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleToggleOpen(a: AssessmentRecord) {
    const nextOpen = a.status !== "open";
    setBusyMsg("Atualizando publicação...");
    try {
      const res = await fetch(`/api/assessments/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPublished: nextOpen,
          status: nextOpen ? "open" : "closed",
        }),
      });
      const body = await res.json();
      if (res.ok && body.assessment) {
        setAssessments((prev) =>
          prev.map((item) => (item.id === a.id ? body.assessment : item))
        );
        router.refresh();
      }
    } finally {
      setBusyMsg(null);
    }
  }

  function openEditor(a: AssessmentRecord) {
    setEditAssessment(a);
    setEditQuestions(
      questions.filter(
        (q) => q.assessment_id === a.id && !q.target_submission_id
      )
    );
    setEditUndoStack([]);
    setEditUndoNote(null);
    setRefineText("");
  }

  async function handleSaveEditedQuestions() {
    if (!editAssessment) return;
    setBusyMsg("Salvando questões da avaliação...");
    try {
      const metaRes = await fetch(`/api/assessments/${editAssessment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editAssessment.title,
          instructions: editAssessment.instructions,
          allowStudentFeedback: editAssessment.allow_student_feedback,
          allowRetakes: Boolean(editAssessment.allow_retakes),
          maxAttempts: editAssessment.max_attempts ?? 3,
          antiCheatEnabled: editAssessment.anti_cheat_enabled ?? true,
        }),
      });
      if (metaRes.ok) {
        const metaBody = await metaRes.json();
        setAssessments((prev) =>
          prev.map((a) =>
            a.id === editAssessment.id ? metaBody.assessment : a
          )
        );
      }

      const qRes = await fetch(
        `/api/assessments/${editAssessment.id}/questions`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questions: editQuestions.map((q) => ({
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
              manualGrading: Boolean(q.manual_grading),
              points: Number(q.points) || 1,
            })),
          }),
        }
      );
      const qBody = await qRes.json();
      if (!qRes.ok) {
        setErrorMsg(qBody.error || "Erro ao salvar questões.");
        return;
      }
      setQuestions((prev) => [
        ...prev.filter((q) => q.assessment_id !== editAssessment.id),
        ...(qBody.questions || []),
      ]);
      setEditAssessment(null);
      const recalc = qBody.recalculation;
      if (recalc && recalc.recalculatedSubmissions > 0) {
        setNoticeMsg(
          `Avaliação atualizada e ${recalc.recalculatedSubmissions} entrega(s) recalculada(s).${
            recalc.preservedManualOverrides > 0
              ? ` ${recalc.preservedManualOverrides} nota(s) ajustada(s) manualmente foram mantidas.`
              : ""
          }`
        );
      } else {
        setNoticeMsg("Avaliação atualizada.");
      }
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleRefineEdited(e: React.FormEvent) {
    e.preventDefault();
    if (!editAssessment || refineText.trim().length < 4) return;
    setBusyMsg("Aplicando ajuste via IA...");
    try {
      const res = await fetch("/api/ai/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: classRecord.id,
          targetType:
            editAssessment.assessment_type === "diagnostic"
              ? "diagnostic"
              : "assessment",
          targetId: editAssessment.id,
          instruction: refineText.trim(),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível refinar a avaliação.");
        return;
      }
      setEditAssessment(body.assessment);
      setEditQuestions(body.questions || []);
      setAssessments((prev) =>
        prev.map((a) => (a.id === editAssessment.id ? body.assessment : a))
      );
      setQuestions((prev) => [
        ...prev.filter((q) => q.assessment_id !== editAssessment.id),
        ...(body.questions || []),
      ]);
      setRefineText("");
      setNoticeMsg(body.summaryOfChanges || "Avaliação ajustada.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleDuplicateAssessment(a: AssessmentRecord) {
    setBusyMsg("Duplicando avaliação...");
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/assessments/${a.id}/duplicate`, {
        method: "POST",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.assessment) {
        setErrorMsg(body.error || "Não foi possível duplicar a avaliação.");
        return;
      }
      setAssessments((prev) => [...prev, body.assessment]);
      setQuestions((prev) => [...prev, ...(body.questions || [])]);
      setNoticeMsg(`Cópia "${body.assessment.title}" criada como rascunho.`);
      router.refresh();
    } catch {
      setErrorMsg("Falha de conexão ao duplicar avaliação.");
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusyMsg("Excluindo avaliação...");
    try {
      const res = await fetch(`/api/assessments/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setAssessments((prev) =>
          prev.filter((a) => a.id !== deleteTarget.id)
        );
        setDeleteTarget(null);
        router.refresh();
      }
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleSaveOverride(params: {
    submissionId: string;
    questionId: string;
    answerId: string | null;
    teacherOverrideScore: number | null;
    teacherOverrideNote: string | null;
  }): Promise<boolean> {
    setBusyMsg("Salvando nota ajustada...");
    setErrorMsg(null);
    try {
      const result = await saveSubmissionAnswerGradeClient(params);
      if (!result.ok || !result.answer) {
        setErrorMsg(result.error || "Não foi possível salvar revisão.");
        return false;
      }

      const savedAnswer = result.answer;
      setAnswers((prev) => {
        const exists = prev.some((a) => a.id === savedAnswer.id);
        return exists
          ? prev.map((a) => (a.id === savedAnswer.id ? savedAnswer : a))
          : [...prev, savedAnswer];
      });
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === params.submissionId
            ? {
                ...s,
                total_score_pct: result.totalScorePct ?? null,
                status: result.status ?? "graded",
              }
            : s
        )
      );
      setNoticeMsg("Nota atualizada e recalculada no Mapa de Lacunas.");
      router.refresh();
      return true;
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleRegrade(submissionId: string) {
    setBusyMsg("Reprocessando correção das respostas automáticas...");
    setErrorMsg(null);
    try {
      const result = await regradeSubmissionClient(submissionId);
      if (!result.ok || !result.submission) {
        setErrorMsg(result.error || "Erro ao reprocessar correção.");
        return;
      }
      setSubmissions((prev) =>
        prev.map((s) => (s.id === submissionId ? result.submission! : s))
      );
      const updatedList = result.answers || [];
      setAnswers((prev) => {
        const nextMap = new Map(prev.map((a) => [a.id, a]));
        for (const updated of updatedList) {
          nextMap.set(updated.id, updated);
        }
        return [...nextMap.values()];
      });
      setNoticeMsg("Correção atualizada.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  const editAssessmentSubCount = editAssessment
    ? submissions.filter((s) => s.assessment_id === editAssessment.id).length
    : 0;

  const activeAssessmentSubs = submissionsAssessment
    ? submissions.filter((s) => {
        if (s.assessment_id !== submissionsAssessment.id) return false;
        if (submissionsFilter === "pending") return s.status !== "graded";
        return true;
      })
    : [];

  const selectedSubmission = selectedSubmissionId
    ? submissions.find((s) => s.id === selectedSubmissionId) || null
    : null;
  const selectedSubmissionQuestions = selectedSubmission
    ? questions.filter((q) => q.assessment_id === selectedSubmission.assessment_id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-editorial text-2xl font-normal text-[var(--ink-primary)]">
            Tarefas, provas e revisões
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Gere atividades focadas nos tópicos com menor domínio. Aplique online pelo código da sala ou imprima em PDF A4.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setGenOpen(true)}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          <span>Gerar nova avaliação</span>
        </button>
      </div>

      {errorMsg ? (
        <FriendlyErrorAlert message={errorMsg} />
      ) : null}

      {busyMsg || noticeMsg ? (
        <div
          role="status"
          className="rounded-xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--ink-primary)]"
        >
          {busyMsg || noticeMsg}
        </div>
      ) : null}

      {/* Assessments list */}
      {assessments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--hairline-strong)] bg-[var(--bg-card)] p-12 text-center">
          <p className="text-sm text-[var(--ink-secondary)]">
            Nenhuma avaliação criada nesta turma ainda.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {assessments.map((a) => {
            const qList = questions.filter((q) => q.assessment_id === a.id);
            const subList = submissions.filter((s) => s.assessment_id === a.id);
            const gradedScores = subList
              .filter((s) => s.total_score_pct !== null)
              .map((s) => Number(s.total_score_pct));
            const avg =
              gradedScores.length > 0
                ? gradedScores.reduce((x, y) => x + y, 0) / gradedScores.length
                : null;

            return (
              <div
                key={a.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded bg-[var(--bg-raised)] px-2 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                      {ASSESSMENT_TYPE_LABELS[a.assessment_type]}
                    </span>
                    <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                      Código: {a.share_code}
                    </span>
                  </div>

                  <h3 className="mt-2.5 text-lg font-medium text-[var(--ink-primary)]">
                    {a.title}
                  </h3>
                  <p className="mt-1 font-mono-num text-xs text-[var(--ink-secondary)]">
                    {qList.length} questões · {subList.length} entregas · Média:{" "}
                    {formatPct(avg)}
                  </p>

                  {subList.length > 0 ? (
                    <div className="mt-3 rounded-lg border border-[var(--hairline)] bg-[var(--bg-surface)] p-2.5 text-xs">
                      <p className="font-medium text-[var(--ink-muted)]">
                        Últimas entregas
                      </p>
                      <div className="mt-1 space-y-1">
                        {subList.slice(0, 3).map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between text-[var(--ink-primary)]"
                          >
                            <span>
                              {studentMap.get(s.student_id)?.display_name ||
                                "Aluno"}
                            </span>
                            <span className="font-mono-num">
                              {formatPct(
                                s.total_score_pct !== null
                                  ? Number(s.total_score_pct)
                                  : null
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <SelectablePill
                      selected={a.status === "open"}
                      label={a.status === "open" ? "Aberta" : "Fechada"}
                      onClick={() => handleToggleOpen(a)}
                    />
                    <button
                      type="button"
                      onClick={() => setQrAssessment(a)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                    >
                      <QrCode className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>QR / Link</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSubmissionsFilter("all");
                        setSubmissionsAssessment(a);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Entregas ({subList.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditor(a)}
                      className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyMsg)}
                      onClick={() => handleDuplicateAssessment(a)}
                      title="Criar uma cópia desta avaliação"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-50"
                    >
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Duplicar</span>
                    </button>
                    <Link
                      href={`/print/assessment/${a.id}`}
                      target="_blank"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                    >
                      <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>PDF</span>
                    </Link>
                    <a
                      href={`/api/export/docx/assessment/${a.id}?mode=student`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                      title="Baixar versão do aluno em Word (.docx)"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Aluno .docx</span>
                    </a>
                    <a
                      href={`/api/export/docx/assessment/${a.id}?mode=teacher`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                      title="Baixar versão do professor com gabarito em Word (.docx)"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Prof. .docx</span>
                    </a>
                    <button
                      type="button"
                      aria-label="Baixar Markdown"
                      onClick={() =>
                        downloadTextFile(
                          `${a.share_code.toLowerCase()}.md`,
                          assessmentToMarkdown(a, qList)
                        )
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                    {a.assessment_type !== "diagnostic" ? (
                      <button
                        type="button"
                        aria-label="Excluir avaliação"
                        onClick={() => setDeleteTarget(a)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--hairline)] text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Generate New Assessment Modal */}
      <ModalDialog
        open={genOpen}
        onClose={() => !busyMsg && setGenOpen(false)}
        title="Gerar tarefa, prova ou revisão"
        description="Direciona automaticamente as questões para os tópicos com maior necessidade de reforço."
        size="lg"
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        <form onSubmit={handleGenerateAssessment} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(["homework", "exam", "review"] as const).map((typeKey) => (
              <SelectablePill
                key={typeKey}
                selected={genType === typeKey}
                label={ASSESSMENT_TYPE_LABELS[typeKey as AssessmentType]}
                onClick={() => setGenType(typeKey)}
              />
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                Título ou foco específico (opcional)
              </label>
              <input
                type="text"
                value={genTitleHint}
                onChange={(e) => setGenTitleHint(e.target.value)}
                placeholder="Ex: Lista de reforço em frações"
                className="ps-input mt-1 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                Quantidade de questões
              </label>
              <input
                type="number"
                min={3}
                max={20}
                value={genCount}
                onChange={(e) =>
                  setGenCount(Math.max(3, Math.min(20, Number(e.target.value) || 6)))
                }
                className="ps-input mt-1 font-mono-num text-sm"
              />
            </div>
            {units.length > 0 ? (
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Vincular à unidade (opcional)
                </label>
                <select
                  value={genUnitId}
                  onChange={(e) => setGenUnitId(e.target.value)}
                  className="ps-input mt-1 text-sm"
                >
                  <option value="">Turma geral</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {lessons.length > 0 ? (
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Vincular à aula (opcional)
                </label>
                <select
                  value={genLessonId}
                  onChange={(e) => setGenLessonId(e.target.value)}
                  className="ps-input mt-1 text-sm"
                >
                  <option value="">Sem aula específica</option>
                  {lessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      Aula {l.lesson_number}: {l.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[var(--ink-muted)]">
              Tópicos prioritários ({genTopicIds.length} selecionados)
            </p>
            <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-lg border border-[var(--hairline)] bg-[var(--bg-page)] p-3">
              {topics.map((t) => (
                <SelectablePill
                  key={t.id}
                  selected={genTopicIds.includes(t.id)}
                  label={t.title}
                  onClick={() => toggleGenTopic(t.id)}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <SelectablePill
              selected={genPublish}
              label="Publicar imediatamente para os alunos responderem online"
              onClick={() => setGenPublish((v) => !v)}
            />
            {genType === "homework" ? (
              <SelectablePill
                selected={genAllowRetakes}
                label="Permitir 3 tentativas (gabarito só no final)"
                onClick={() => setGenAllowRetakes((v) => !v)}
              />
            ) : null}
            <SelectablePill
              selected={genAntiCheat}
              label="Modo anti-cola (embaralhar e bloquear copiar/colar)"
              onClick={() => setGenAntiCheat((v) => !v)}
            />
            <SelectablePill
              selected={genAvoidExisting}
              label="Questões diferentes das já usadas"
              onClick={() => setGenAvoidExisting((v) => !v)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={() => setGenOpen(false)}
              className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm text-[var(--ink-primary)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={Boolean(busyMsg)}
              className="h-9 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {busyMsg ? "Gerando..." : "Gerar avaliação"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* QR Code Modal */}
      <ModalDialog
        open={Boolean(qrAssessment)}
        onClose={() => setQrAssessment(null)}
        title={qrAssessment?.title || "Compartilhar avaliação"}
      >
        {qrAssessment ? <QrCodeBox shareCode={qrAssessment.share_code} /> : null}
      </ModalDialog>

      {/* Edit Assessment Modal */}
      <ModalDialog
        open={Boolean(editAssessment)}
        onClose={() => !busyMsg && setEditAssessment(null)}
        title="Editar avaliação e questões"
        size="lg"
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        {editAssessment ? (
          <div className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
            {errorMsg ? <FriendlyErrorAlert message={errorMsg} /> : null}
            {editUndoNote || editUndoStack.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                <span>
                  {editUndoNote || "Alteração recente nas questões."}
                </span>
                {editUndoStack.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleUndoEditQuestions}
                    className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Desfazer (Ctrl+Z)</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            {editAssessmentSubCount > 0 ? (
              <div className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                Esta avaliação já possui {editAssessmentSubCount} entrega(s). Ao editar o gabarito ou os pesos e salvar, as questões objetivas serão recalculadas automaticamente (ajustes manuais anteriores são mantidos).
              </div>
            ) : (
              <form
                onSubmit={handleRefineEdited}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <input
                  type="text"
                  value={refineText}
                  onChange={(e) => setRefineText(e.target.value)}
                  placeholder="Pedir ajuste via IA nesta avaliação..."
                  className="ps-input flex-1 text-sm"
                />
                <button
                  type="submit"
                  disabled={Boolean(busyMsg) || refineText.trim().length < 4}
                  className="h-10 shrink-0 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)]"
                >
                  Refinar com IA
                </button>
              </form>
            )}

            <div>
              <label className="block text-xs text-[var(--ink-muted)]">
                Título
              </label>
              <input
                type="text"
                value={editAssessment.title}
                onChange={(e) =>
                  setEditAssessment({
                    ...editAssessment,
                    title: e.target.value,
                  })
                }
                className="ps-input mt-1 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <SelectablePill
                selected={Boolean(editAssessment.allow_retakes)}
                label="Permitir 3 tentativas (gabarito só ao finalizar)"
                onClick={() =>
                  setEditAssessment({
                    ...editAssessment,
                    allow_retakes: !editAssessment.allow_retakes,
                    max_attempts: 3,
                  })
                }
              />
              <SelectablePill
                selected={editAssessment.anti_cheat_enabled ?? true}
                label="Modo anti-cola"
                onClick={() =>
                  setEditAssessment({
                    ...editAssessment,
                    anti_cheat_enabled: !(
                      editAssessment.anti_cheat_enabled ?? true
                    ),
                  })
                }
              />
            </div>

            <div className="space-y-3">
              {editQuestions.map((q, idx) => (
                <QuestionEditorCard
                  key={q.id}
                  question={q}
                  index={idx}
                  totalCount={editQuestions.length}
                  topics={topics}
                  subject={classRecord.subject}
                  educationLevel={classRecord.education_level}
                  onUpdate={(patch) =>
                    setEditQuestions((prev) =>
                      prev.map((item) =>
                        item.id === q.id ? { ...item, ...patch } : item
                      )
                    )
                  }
                  onMove={(dir) => {
                    pushEditUndo("ordem das questões");
                    setEditQuestions((prev) =>
                      moveQuestionInList(prev, q.id, dir)
                    );
                  }}
                  onDuplicate={() => {
                    pushEditUndo(`Questão ${idx + 1} duplicada`);
                    setEditQuestions((prev) =>
                      duplicateQuestionInList(prev, q.id)
                    );
                  }}
                  onRemove={() => {
                    pushEditUndo(`Questão ${idx + 1} removida`);
                    setEditQuestions((prev) =>
                      prev.filter((item) => item.id !== q.id)
                    );
                  }}
                  onBeforeReplace={(label) => pushEditUndo(label)}
                  onError={setErrorMsg}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    pushEditUndo("questão objetiva adicionada");
                    setEditQuestions((prev) => [
                      ...prev,
                      createBlankQuestion({
                        assessmentId: editAssessment.id,
                        topicId: topics[0]?.id ?? null,
                        orderIndex: prev.length,
                        questionType: "multiple_choice",
                      }),
                    ]);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Adicionar objetiva</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pushEditUndo("questão dissertativa adicionada");
                    setEditQuestions((prev) => [
                      ...prev,
                      createBlankQuestion({
                        assessmentId: editAssessment.id,
                        topicId: topics[0]?.id ?? null,
                        orderIndex: prev.length,
                        questionType: "open_ended",
                      }),
                    ]);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>Adicionar dissertativa</span>
                </button>
                {editUndoStack.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleUndoEditQuestions}
                    title="Voltar atrás (Ctrl+Z)"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Desfazer (Ctrl+Z)</span>
                  </button>
                ) : null}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditAssessment(null)}
                  className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm text-[var(--ink-primary)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyMsg)}
                  onClick={handleSaveEditedQuestions}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  <Save className="h-4 w-4" strokeWidth={1.5} />
                  <span>Salvar alterações</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => !busyMsg && setDeleteTarget(null)}
        title="Excluir avaliação"
        description={
          deleteTarget
            ? `Tem certeza que deseja excluir "${deleteTarget.title}" e todas as entregas vinculadas?`
            : undefined
        }
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setDeleteTarget(null)}
            className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleConfirmDelete}
            className="h-9 rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90"
          >
            Confirmar exclusão
          </button>
        </div>
      </ModalDialog>

      {/* Assessment Submissions List Modal */}
      <ModalDialog
        open={Boolean(submissionsAssessment) && !selectedSubmission}
        onClose={() => !busyMsg && setSubmissionsAssessment(null)}
        title={
          submissionsAssessment
            ? `Entregas — ${submissionsAssessment.title}`
            : "Entregas"
        }
        description="Abra qualquer entrega para corrigir apenas as questões que quiser manualmente ou reprocessar as dissertativas."
        size="lg"
      >
        {submissionsAssessment ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <SelectablePill
                selected={submissionsFilter === "all"}
                label="Todas"
                onClick={() => setSubmissionsFilter("all")}
              />
              <SelectablePill
                selected={submissionsFilter === "pending"}
                label="Pendentes de revisão"
                onClick={() => setSubmissionsFilter("pending")}
              />
            </div>

            {activeAssessmentSubs.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--ink-muted)]">
                Nenhuma entrega encontrada neste filtro.
              </p>
            ) : (
              <div className="max-h-[60vh] overflow-y-auto">
                <ResponsiveTable
                  caption="Entregas dos alunos"
                  columns={["Aluno", "Status", "Nota", "Enviado em", "Ações"]}
                >
                  {activeAssessmentSubs.map((sub) => {
                    const student = studentMap.get(sub.student_id);
                    const scoreNum =
                      sub.total_score_pct !== null
                        ? Number(sub.total_score_pct)
                        : null;
                    const band =
                      scoreNum === null
                        ? "unmeasured"
                        : classifyMasteryBand(scoreNum);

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
                              Alertas: {sub.tab_switch_count ?? 0} troca(s) ·{" "}
                              {sub.paste_attempt_count ?? 0} colagem(ns)
                            </div>
                          ) : null}
                        </th>
                        <td>
                          <MasteryBadge band={band} scorePct={scoreNum} />
                        </td>
                        <td className="font-mono-num">{formatPct(scoreNum)}</td>
                        <td className="font-mono-num text-xs text-[var(--ink-muted)]">
                          {formatDateBR(sub.submitted_at || sub.started_at)}
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedSubmissionId(sub.id)}
                              className="rounded-md border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                            >
                              Revisar e corrigir
                            </button>
                            {sub.status !== "graded" ? (
                              <button
                                type="button"
                                disabled={Boolean(busyMsg)}
                                onClick={() => void handleRegrade(sub.id)}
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
              </div>
            )}
          </div>
        ) : null}
      </ModalDialog>

      <SubmissionReviewModal
        submission={selectedSubmission}
        student={
          selectedSubmission
            ? studentMap.get(selectedSubmission.student_id) || null
            : null
        }
        questions={selectedSubmissionQuestions}
        answers={answers}
        topics={topics}
        busy={Boolean(busyMsg)}
        onClose={() => setSelectedSubmissionId(null)}
        onSaveAnswerGrade={handleSaveOverride}
        onRegrade={handleRegrade}
      />
    </div>
  );
}
