"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Copy,
  Download,
  FileDown,
  Printer,
  Trash2,
  Zap,
} from "lucide-react";
import { InstitutionalPrintHeader } from "@/components/print/institutional-print-header";
import { FriendlyErrorAlert } from "@/components/ui/friendly-error-alert";
import { SelectablePill } from "@/components/ui/mastery-margin";
import { MathText } from "@/components/ui/math-text";
import { CardSkeleton } from "@/components/ui/skeleton";
import { fetchAiWithRetry } from "@/lib/ai/fetch-with-retry";
import type { GeneratedAssessmentSchema } from "@/lib/ai/schemas";
import type { InstitutionalHeaderData } from "@/lib/supabase/profile-header";
import { downloadTextFile, formatDateBR } from "@/lib/utils";
import type { LessonPlanContent, QuickLessonRecord } from "@/types/domain";
import type { z } from "zod";

type GeneratedExercises = z.infer<typeof GeneratedAssessmentSchema>;

interface QuickLessonResult {
  subject: string;
  educationLevel: string | null;
  topic: string;
  durationMin: number;
  commonMistakes: string | null;
  planContent: LessonPlanContent;
  exercises: GeneratedExercises | null;
}

const EDUCATION_LEVELS = [
  "Ensino Fundamental II",
  "Ensino Médio",
  "Ensino Superior",
  "Ensino Técnico",
  "Curso Livre / Mentoria",
];

function quickLessonToMarkdown(res: QuickLessonResult): string {
  const p = res.planContent;
  const lines: string[] = [
    `# ${res.topic}`,
    `${res.subject}${res.educationLevel ? ` · ${res.educationLevel}` : ""} · ${
      res.durationMin
    } min`,
    "",
  ];

  if (res.commonMistakes) {
    lines.push(`> Dificuldades comuns atendidas: ${res.commonMistakes}`, "");
  }

  lines.push("## Objetivos");
  p.objectives.forEach((o) => lines.push(`- ${o}`));
  lines.push("");

  if (p.practicalFocus) {
    lines.push("## Sugestão de aula prática", p.practicalFocus, "");
  }

  if (p.boardSummary) {
    lines.push("## Conteúdo para passar no quadro", p.boardSummary, "");
  }

  lines.push(
    `## 1. Aquecimento e revisão inicial (${p.warmupRetrieval.durationMin} min)`,
    p.warmupRetrieval.activity,
    `Conexão prévia: ${p.warmupRetrieval.priorTopicConnection}`
  );
  p.warmupRetrieval.questions.forEach((q, i) => lines.push(`${i + 1}. ${q}`));
  lines.push("");

  lines.push(
    `## 2. Explicação guiada (${p.guidedInstruction.durationMin} min)`
  );
  p.guidedInstruction.chunks.forEach((c) => {
    lines.push(`### ${c.title}`, c.explanation);
    lines.push(`- Dificuldade atendida: ${c.misconceptionAddressed}`);
    lines.push(`- Exemplo resolvido: ${c.workedExample}`);
    lines.push(`- Quadro: ${c.boardNotes}`, "");
  });

  lines.push(`## 3. Prática em sala (${p.activePractice.durationMin} min)`);
  p.activePractice.activities.forEach((a, i) => {
    lines.push(`${i + 1}. [${a.difficulty}] ${a.prompt}`);
    lines.push(`   Resolução esperada: ${a.expectedSolution}`);
  });
  lines.push(
    `- Checagem final: ${p.activePractice.exitTicket.question}`,
    `- Critério: ${p.activePractice.exitTicket.masteryCriteria}`,
    ""
  );

  lines.push(
    "## 4. Tarefa e revisão",
    `- Tarefa: ${p.homeworkAndSpacing.homeworkSummary}`,
    `- Apoio: ${p.homeworkAndSpacing.differentiationSupport}`,
    `- Desafio: ${p.homeworkAndSpacing.differentiationChallenge}`,
    `- Revisão futura: ${p.homeworkAndSpacing.spacedReviewHook}`,
    ""
  );

  if (p.siapSummary) {
    lines.push("## Registro para o SIAP", p.siapSummary, "");
  }

  if (res.exercises && res.exercises.questions.length > 0) {
    lines.push("## Mini-lista de exercícios", "");
    res.exercises.questions.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q.prompt}`);
      if (q.questionType === "multiple_choice" && Array.isArray(q.options)) {
        q.options.forEach((o, oIdx) => {
          const mark = q.correctOptionIndex === oIdx ? " [CORRETA]" : "";
          lines.push(`   - ${String.fromCharCode(65 + oIdx)}) ${o.label}${mark}`);
        });
      } else if (q.expectedAnswer) {
        lines.push(`   - Resposta esperada: ${q.expectedAnswer}`);
      }
      lines.push("");
    });
  }

  return lines.join("\n");
}

export function QuickLessonWorkspace({
  defaultEducationLevel,
  initialHistory = [],
  institutionalHeader = null,
}: {
  defaultEducationLevel?: string | null;
  initialHistory?: QuickLessonRecord[];
  institutionalHeader?: InstitutionalHeaderData | null;
}) {
  const [history, setHistory] = useState<QuickLessonRecord[]>(initialHistory);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [educationLevel, setEducationLevel] = useState(
    defaultEducationLevel || "Ensino Médio"
  );
  const [topic, setTopic] = useState("");
  const [durationMin, setDurationMin] = useState(50);
  const [commonMistakes, setCommonMistakes] = useState("");
  const [includeExercises, setIncludeExercises] = useState(true);
  const [questionCount, setQuestionCount] = useState(4);

  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<QuickLessonResult | null>(null);
  const [viewMode, setViewMode] = useState<"teacher" | "student">("teacher");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadingDocx, setDownloadingDocx] = useState<
    "teacher" | "student" | null
  >(null);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  }

  async function handleGenerate(e?: React.FormEvent) {
    e?.preventDefault();
    setErrorMsg(null);
    if (subject.trim().length < 2 || topic.trim().length < 3) {
      setErrorMsg("Informe a disciplina e o tema da aula.");
      return;
    }

    setBusyMsg(
      "Montando sua aula em 5 blocos com prática, quadro, slides e exercícios..."
    );
    try {
      const { ok, data } = await fetchAiWithRetry<
        QuickLessonResult & { savedRecord?: QuickLessonRecord | null }
      >({
        url: "/api/lessons/quick",
        body: {
          subject: subject.trim(),
          educationLevel: educationLevel.trim() || null,
          topic: topic.trim(),
          durationMin,
          commonMistakes: commonMistakes.trim() || null,
          includeExercises,
          questionCount,
        },
        onRetryStatus: (attempt, max) =>
          setBusyMsg(
            `Servidores ocupados — tentando gerar novamente automaticamente (${attempt}/${max})...`
          ),
      });

      if (!ok || !data.planContent) {
        setErrorMsg(data.error || "Não foi possível gerar a aula rápida.");
        return;
      }

      if (data.savedRecord) {
        setHistory((prev) => [
          data.savedRecord!,
          ...prev.filter((item) => item.id !== data.savedRecord!.id),
        ]);
        setActiveHistoryId(data.savedRecord.id);
      } else {
        setActiveHistoryId(null);
      }

      setResult({
        subject: data.subject,
        educationLevel: data.educationLevel,
        topic: data.topic,
        durationMin: data.durationMin,
        commonMistakes: data.commonMistakes,
        planContent: data.planContent,
        exercises: data.exercises ?? null,
      });
    } finally {
      setBusyMsg(null);
    }
  }

  function handleOpenHistoryItem(item: QuickLessonRecord) {
    setActiveHistoryId(item.id);
    setSubject(item.subject);
    setEducationLevel(item.education_level || "Ensino Médio");
    setTopic(item.topic);
    setDurationMin(item.duration_min);
    setCommonMistakes(item.common_mistakes || "");
    setResult({
      subject: item.subject,
      educationLevel: item.education_level,
      topic: item.topic,
      durationMin: item.duration_min,
      commonMistakes: item.common_mistakes,
      planContent: item.plan_content,
      exercises: item.exercises as GeneratedExercises | null,
    });
  }

  async function handleDeleteHistoryItem(id: string) {
    const res = await fetch(`/api/lessons/quick/${id}`, { method: "DELETE" });
    if (res.ok) {
      setHistory((prev) => prev.filter((item) => item.id !== id));
      if (activeHistoryId === id) {
        setActiveHistoryId(null);
      }
    }
  }

  async function handleDownloadDocx(mode: "teacher" | "student") {
    if (!result) return;
    setDownloadingDocx(mode);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/export/docx/quick-lesson", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: result.subject,
          educationLevel: result.educationLevel,
          title: result.topic,
          durationMin: result.durationMin,
          commonMistakes: result.commonMistakes || "",
          mode,
          planContent: result.planContent,
          exercises: result.exercises,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.error || "Erro ao gerar o arquivo Word (.docx).");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        mode === "student" ? "aula-rapida-aluno.docx" : "aula-rapida-professor.docx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErrorMsg("Erro de rede ao baixar o arquivo .docx.");
    } finally {
      setDownloadingDocx(null);
    }
  }

  const wizardHref = result
    ? `/turmas/nova?${new URLSearchParams({
        subject: result.subject,
        level: result.educationLevel || "",
        topic: result.topic,
        duration: String(result.durationMin),
      }).toString()}`
    : "/turmas/nova";

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-8">
      {/* Header + Form (hidden on print) */}
      <div className="no-print space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--hairline)] pb-6">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
              <Zap className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Modo rápido sem cadastro de turma</span>
            </p>
            <h1 className="mt-1 font-editorial text-3xl font-normal text-[var(--ink-primary)]">
              Aula avulsa rápida
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Gere em segundos um plano completo com sugestão prática, conteúdo para o quadro, slides, SIAP e exercícios — pronto para imprimir ou baixar em Word (.docx).
            </p>
          </div>

          <Link
            href="/dashboard"
            className="text-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            Voltar ao painel
          </Link>
        </div>

        {errorMsg ? (
          <FriendlyErrorAlert
            message={errorMsg}
            onRetry={() => void handleGenerate()}
          />
        ) : null}

        <form
          onSubmit={handleGenerate}
          className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6 space-y-5"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="ql-subject"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Disciplina
              </label>
              <input
                id="ql-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex: Matemática, Física, História, Biologia"
                className="ps-input mt-1.5"
              />
            </div>

            <div>
              <label
                htmlFor="ql-level"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Nível de ensino
              </label>
              <input
                id="ql-level"
                list="ql-levels"
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                className="ps-input mt-1.5"
              />
              <datalist id="ql-levels">
                {EDUCATION_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl} />
                ))}
              </datalist>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="ql-topic"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Tema desta aula
              </label>
              <input
                id="ql-topic"
                type="text"
                required
                minLength={3}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Ex: Operações com frações e regras de sinais / Leis de Newton"
                className="ps-input mt-1.5"
              />
            </div>

            <div>
              <label
                htmlFor="ql-duration"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Duração da aula (minutos)
              </label>
              <input
                id="ql-duration"
                type="number"
                min={15}
                max={240}
                value={durationMin}
                onChange={(e) =>
                  setDurationMin(
                    Math.max(15, Math.min(240, Number(e.target.value) || 50))
                  )
                }
                className="ps-input mt-1.5 font-mono-num"
              />
            </div>

            <div>
              <label
                htmlFor="ql-qcount"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Questões na mini-lista
              </label>
              <input
                id="ql-qcount"
                type="number"
                min={3}
                max={10}
                disabled={!includeExercises}
                value={questionCount}
                onChange={(e) =>
                  setQuestionCount(
                    Math.max(3, Math.min(10, Number(e.target.value) || 4))
                  )
                }
                className="ps-input mt-1.5 font-mono-num disabled:opacity-50"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="ql-mistakes"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                O que os alunos costumam errar nisso? (opcional)
              </label>
              <textarea
                id="ql-mistakes"
                rows={2}
                value={commonMistakes}
                onChange={(e) => setCommonMistakes(e.target.value)}
                placeholder="Ex: Somam denominadores em frações diferentes, erram jogo de sinal na multiplicação..."
                className="ps-input mt-1.5 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <SelectablePill
              selected={includeExercises}
              label="Incluir mini-lista de exercícios"
              onClick={() => setIncludeExercises((v) => !v)}
            />

            <button
              type="submit"
              disabled={Boolean(busyMsg)}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <Zap className="h-4 w-4" strokeWidth={1.5} />
              <span>{busyMsg ? busyMsg : "Gerar aula completa agora"}</span>
            </button>
          </div>
        </form>

        {history.length > 0 ? (
          <section className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
                <h2 className="text-sm font-medium text-[var(--ink-primary)]">
                  Aulas avulsas salvas ({history.length})
                </h2>
              </div>
              <span className="text-xs text-[var(--ink-muted)]">
                Reabra qualquer aula em 1 clique sem gerar novamente
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {history.map((item) => {
                const isActive = activeHistoryId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`flex items-start justify-between gap-2 rounded-xl border p-3 transition-colors ${
                      isActive
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-raised)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenHistoryItem(item)}
                      className="flex-1 text-left min-w-0"
                    >
                      <p className="truncate text-xs font-medium text-[var(--accent)]">
                        {item.subject} · {item.duration_min} min
                      </p>
                      <p className="mt-0.5 truncate text-sm font-medium text-[var(--ink-primary)]">
                        {item.topic}
                      </p>
                      <p className="mt-0.5 font-mono-num text-[11px] text-[var(--ink-muted)]">
                        {formatDateBR(item.created_at)}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="Excluir aula salva"
                      onClick={() => void handleDeleteHistoryItem(item.id)}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--ink-muted)] hover:text-[var(--mastery-critical)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>

      {busyMsg && !result ? (
        <div className="no-print space-y-4">
          <CardSkeleton lines={4} />
          <CardSkeleton lines={5} />
        </div>
      ) : null}

      {result ? (
        <div className="space-y-6">
          {/* Action bar (hidden on print) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-4">
            <div className="flex rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("teacher")}
                className={`rounded-md px-3 py-1.5 font-medium ${
                  viewMode === "teacher"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                Versão Professor
              </button>
              <button
                type="button"
                onClick={() => setViewMode("student")}
                className={`rounded-md px-3 py-1.5 font-medium ${
                  viewMode === "student"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                Versão Aluno
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
              >
                <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Imprimir A4</span>
              </button>
              <button
                type="button"
                disabled={downloadingDocx !== null}
                onClick={() => handleDownloadDocx("student")}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-60"
              >
                <FileDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>
                  {downloadingDocx === "student"
                    ? "Gerando..."
                    : "Aluno .docx"}
                </span>
              </button>
              <button
                type="button"
                disabled={downloadingDocx !== null}
                onClick={() => handleDownloadDocx("teacher")}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)] disabled:opacity-60"
              >
                <FileDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>
                  {downloadingDocx === "teacher"
                    ? "Gerando..."
                    : "Professor .docx"}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    "aula-rapida.md",
                    quickLessonToMarkdown(result)
                  )
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>.md</span>
              </button>
              <Link
                href={wizardHref}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <span>Criar turma completa com este tema</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Link>
            </div>
          </div>

          {/* Printable A4 Sheet */}
          <article className="print-sheet mx-auto rounded-2xl border border-[var(--hairline)] bg-white p-8 text-[#111111] shadow-sm space-y-6">
            <InstitutionalPrintHeader header={institutionalHeader} />
            <header className="border-b border-[#d4d4d4] pb-4">
              <p className="text-xs text-[#555555]">
                {result.subject}
                {result.educationLevel ? ` · ${result.educationLevel}` : ""} ·{" "}
                {result.durationMin} minutos ·{" "}
                {viewMode === "teacher"
                  ? "Versão do Professor"
                  : "Material do Aluno"}
              </p>
              <h2 className="mt-1 font-editorial text-2xl font-normal">
                {result.topic}
              </h2>
              {viewMode === "teacher" && result.commonMistakes ? (
                <p className="mt-2 text-xs text-[#444444]">
                  <strong>Erros comuns atendidos: </strong>
                  {result.commonMistakes}
                </p>
              ) : null}
            </header>

            <section className="print-avoid-break">
              <h3 className="text-base font-semibold">Objetivos da aula</h3>
              <ul className="mt-2 list-disc pl-5 text-sm space-y-1">
                {result.planContent.objectives.map((o, idx) => (
                  <li key={idx}>
                    <MathText text={o} />
                  </li>
                ))}
              </ul>
            </section>

            {result.planContent.practicalFocus ? (
              <section className="print-avoid-break rounded-lg border border-[#d4d4d4] bg-[#fafafa] p-3.5 text-xs">
                <h3 className="text-sm font-semibold">
                  Sugestão de aula prática
                </h3>
                <p className="mt-1 leading-relaxed">
                  <MathText text={result.planContent.practicalFocus} />
                </p>
              </section>
            ) : null}

            {result.planContent.boardSummary ? (
              <section className="print-avoid-break rounded-lg border border-[#14534B] p-4 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#14534B]">
                    Conteúdo pronto para passar no quadro
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      copyText("board", result.planContent.boardSummary || "")
                    }
                    className="no-print inline-flex items-center gap-1 rounded border border-[#14534B]/40 px-2 py-0.5 text-[11px] font-medium text-[#14534B]"
                  >
                    <Copy className="h-3 w-3" strokeWidth={1.5} />
                    <span>
                      {copiedKey === "board" ? "Copiado!" : "Copiar quadro"}
                    </span>
                  </button>
                </div>
                <div className="whitespace-pre-line leading-relaxed">
                  <MathText text={result.planContent.boardSummary} />
                </div>
              </section>
            ) : null}

            {viewMode === "teacher" ? (
              <section className="print-avoid-break space-y-1.5 text-sm">
                <h3 className="text-base font-semibold">
                  1. Aquecimento e revisão inicial (
                  {result.planContent.warmupRetrieval.durationMin} min)
                </h3>
                <p>
                  <MathText text={result.planContent.warmupRetrieval.activity} />
                </p>
                <p className="text-xs text-[#444444]">
                  Conexão prévia:{" "}
                  <MathText
                    text={result.planContent.warmupRetrieval.priorTopicConnection}
                  />
                </p>
                <ol className="list-decimal pl-5 text-xs space-y-1 pt-1">
                  {result.planContent.warmupRetrieval.questions.map((q, i) => (
                    <li key={i}>
                      <MathText text={q} />
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            <section className="space-y-3">
              <h3 className="text-base font-semibold">
                {viewMode === "teacher"
                  ? `2. Explicação guiada (${result.planContent.guidedInstruction.durationMin} min)`
                  : "Conteúdo e exemplos resolvidos"}
              </h3>
              {result.planContent.guidedInstruction.chunks.map((c, idx) => (
                <div
                  key={idx}
                  className="print-avoid-break rounded-lg border border-[#d4d4d4] p-3 text-xs space-y-1.5"
                >
                  <p className="text-sm font-semibold">{c.title}</p>
                  <p>
                    <MathText text={c.explanation} />
                  </p>
                  {viewMode === "teacher" ? (
                    <p>
                      <strong>Dificuldade atendida:</strong>{" "}
                      <MathText text={c.misconceptionAddressed} />
                    </p>
                  ) : null}
                  <p>
                    <strong>Exemplo resolvido:</strong>{" "}
                    <MathText text={c.workedExample} />
                  </p>
                  <p>
                    <strong>Resumo no quadro:</strong>{" "}
                    <MathText text={c.boardNotes} />
                  </p>
                </div>
              ))}
            </section>

            <section className="print-avoid-break space-y-2">
              <h3 className="text-base font-semibold">
                {viewMode === "teacher"
                  ? `3. Prática em sala e checagem final (${result.planContent.activePractice.durationMin} min)`
                  : "Atividades em sala"}
              </h3>
              {result.planContent.activePractice.activities.map((act, idx) => (
                <div key={idx} className="text-xs space-y-1">
                  <p className="font-medium">
                    {idx + 1}. [{act.difficulty}] <MathText text={act.prompt} />
                  </p>
                  {viewMode === "teacher" ? (
                    <p className="text-[#444444]">
                      Resolução esperada:{" "}
                      <MathText text={act.expectedSolution} />
                    </p>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <div className="border-b border-[#cccccc]" />
                      <div className="border-b border-[#cccccc]" />
                    </div>
                  )}
                </div>
              ))}

              {viewMode === "teacher" ? (
                <div className="mt-2 rounded border border-[#14534B] p-2.5 text-xs">
                  <p>
                    <strong>Verificação rápida final:</strong>{" "}
                    <MathText
                      text={result.planContent.activePractice.exitTicket.question}
                    />
                  </p>
                  <p>
                    <strong>Critério de domínio:</strong>{" "}
                    <MathText
                      text={
                        result.planContent.activePractice.exitTicket
                          .masteryCriteria
                      }
                    />
                  </p>
                </div>
              ) : null}
            </section>

            {viewMode === "teacher" && result.planContent.slideDeck ? (
              <section className="print-avoid-break rounded-lg border border-[#d4d4d4] p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    Roteiro e prompt para slides
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        "slides",
                        result.planContent.slideDeck?.slideGenerationPrompt || ""
                      )
                    }
                    className="no-print inline-flex items-center gap-1 rounded border border-[#d4d4d4] px-2 py-0.5 text-[11px] font-medium"
                  >
                    <Copy className="h-3 w-3" strokeWidth={1.5} />
                    <span>
                      {copiedKey === "slides" ? "Copiado!" : "Copiar prompt"}
                    </span>
                  </button>
                </div>
                <p className="text-[#444444]">
                  <strong>Prompt: </strong>
                  {result.planContent.slideDeck.slideGenerationPrompt}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {result.planContent.slideDeck.slides.map((s) => (
                    <div
                      key={s.slideNumber}
                      className="rounded border border-[#e5e5e5] p-2"
                    >
                      <p className="font-semibold">
                        Slide {s.slideNumber}: {s.title}
                      </p>
                      <p className="text-[#444444]">
                        {s.bulletPoints.join(" · ")} (Imagem:{" "}
                        {s.visualSuggestion})
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {viewMode === "teacher" && result.planContent.siapSummary ? (
              <section className="print-avoid-break rounded-lg border border-[#d4d4d4] bg-[#fafafa] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    Registro pronto para o SIAP
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      copyText("siap", result.planContent.siapSummary || "")
                    }
                    className="no-print inline-flex items-center gap-1 rounded bg-[#14534B] px-2.5 py-1 text-[11px] font-medium text-white"
                  >
                    <Copy className="h-3 w-3" strokeWidth={1.5} />
                    <span>
                      {copiedKey === "siap" ? "Copiado!" : "Copiar SIAP"}
                    </span>
                  </button>
                </div>
                <p>{result.planContent.siapSummary}</p>
              </section>
            ) : null}

            {result.exercises && result.exercises.questions.length > 0 ? (
              <section className="border-t border-[#d4d4d4] pt-5 space-y-4">
                <h3 className="text-base font-semibold">
                  {result.exercises.title} ({result.exercises.questions.length}{" "}
                  questões)
                </h3>
                {result.exercises.questions.map((q, idx) => (
                  <div
                    key={idx}
                    className="print-avoid-break text-xs space-y-1.5"
                  >
                    <p className="text-sm font-medium">
                      <span className="font-mono-num mr-1.5">{idx + 1}.</span>
                      <MathText text={q.prompt} />
                    </p>
                    {q.questionType === "multiple_choice" &&
                    Array.isArray(q.options) ? (
                      <ul className="space-y-1 pl-4 text-sm">
                        {q.options.map((opt, oIdx) => {
                          const isCorrect = q.correctOptionIndex === oIdx;
                          return (
                            <li
                              key={oIdx}
                              className={
                                viewMode === "teacher" && isCorrect
                                  ? "font-semibold text-[#14534B]"
                                  : ""
                              }
                            >
                              ({String.fromCharCode(65 + oIdx)}){" "}
                              <MathText text={opt.label} />
                              {viewMode === "teacher" && isCorrect
                                ? " [Correta]"
                                : ""}
                            </li>
                          );
                        })}
                      </ul>
                    ) : viewMode === "student" ? (
                      <div className="space-y-3 pt-2">
                        <div className="border-b border-[#cccccc]" />
                        <div className="border-b border-[#cccccc]" />
                      </div>
                    ) : (
                      <p className="rounded bg-[#fafafa] p-2 text-[#444444]">
                        <strong>Resposta esperada: </strong>
                        <MathText text={q.expectedAnswer || ""} />
                      </p>
                    )}
                  </div>
                ))}
              </section>
            ) : null}
          </article>
        </div>
      ) : null}
    </div>
  );
}
