"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  FileUp,
  Plus,
  Trash2,
} from "lucide-react";
import { SelectablePill } from "@/components/ui/mastery-margin";
import { QrCodeBox } from "@/components/ui/qr-code-box";
import { MathText } from "@/components/ui/math-text";
import { FriendlyErrorAlert } from "@/components/ui/friendly-error-alert";
import { fetchAiWithRetry } from "@/lib/ai/fetch-with-retry";
import { BLOOM_LABELS, CATEGORY_LABELS } from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  BloomLevel,
  TopicCategory,
} from "@/types/domain";

interface DraftTopic {
  localId: string;
  title: string;
  description: string;
  category: TopicCategory;
  bnccCode: string | null;
  targetBloom: BloomLevel;
}

const EDUCATION_LEVELS = [
  "Ensino Fundamental II",
  "Ensino Médio",
  "Ensino Superior",
  "Ensino Técnico",
  "Curso Livre / Mentoria",
];

export interface NewClassWizardProps {
  initialSubject?: string;
  initialLevel?: string;
  initialTopic?: string;
  initialDuration?: number;
}

export function NewClassWizard({
  initialSubject,
  initialLevel,
  initialTopic,
  initialDuration,
}: NewClassWizardProps = {}) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Step 1 fields
  const [subject, setSubject] = useState(initialSubject || "");
  const [educationLevel, setEducationLevel] = useState(
    initialLevel || "Ensino Médio"
  );
  const [bnccEnabled, setBnccEnabled] = useState(false);
  const [totalLessons, setTotalLessons] = useState(16);
  const [lessonDurationMin, setLessonDurationMin] = useState(
    initialDuration || 50
  );
  const [lessonsPerWeek, setLessonsPerWeek] = useState(2);
  const [consecutiveLessons, setConsecutiveLessons] = useState(1);
  const [syllabusText, setSyllabusText] = useState(initialTopic || "");
  const [sourceFilename, setSourceFilename] = useState<string | null>(null);
  const [extractingFile, setExtractingFile] = useState(false);

  // Step 2 fields
  const [classTitle, setClassTitle] = useState("");
  const [topics, setTopics] = useState<DraftTopic[]>([]);
  const [diagnosticCount, setDiagnosticCount] = useState(10);

  // Step 3 fields
  const [createdClassId, setCreatedClassId] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<AssessmentRecord | null>(null);
  const [questions, setQuestions] = useState<AssessmentQuestionRecord[]>([]);
  const [step3Tab, setStep3Tab] = useState<"editor" | "preview">("editor");
  const [publishing, setPublishing] = useState(false);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setExtractingFile(true);

    try {
      const fd = new FormData();
      fd.append("mode", "extract_text");
      fd.append("file", file);
      fd.append("subject", subject || "Disciplina");

      const res = await fetch("/api/syllabus/extract", {
        method: "POST",
        body: fd,
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível ler o arquivo.");
        return;
      }

      setSourceFilename(body.filename || file.name);
      setSyllabusText((prev) =>
        prev.trim()
          ? `${body.extractedText}\n\n${prev.trim()}`
          : body.extractedText
      );
    } catch {
      setErrorMsg("Erro ao enviar arquivo da ementa.");
    } finally {
      setExtractingFile(false);
    }
  }

  async function handleExtractTopics(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (subject.trim().length < 2) {
      setErrorMsg("Informe o nome da disciplina.");
      return;
    }
    if (syllabusText.trim().length < 10) {
      setErrorMsg(
        "Escreva o tema principal ou cole a ementa para estruturar os tópicos."
      );
      return;
    }

    setBusyMessage("Analisando ementa e identificando pré-requisitos...");
    try {
      const { ok, data: body } = await fetchAiWithRetry<{
        suggestedTitle?: string;
        topics?: {
          title: string;
          description: string;
          category: TopicCategory;
          bnccCode: string | null;
          targetBloom: BloomLevel;
        }[];
      }>({
        url: "/api/syllabus/extract",
        body: {
          mode: "extract_topics",
          subject: subject.trim(),
          educationLevel: educationLevel.trim() || null,
          bnccEnabled,
          totalLessons,
          syllabusText: syllabusText.trim(),
        },
        onRetryStatus: (attempt, max) =>
          setBusyMessage(
            `Servidor ocupado — tentando novamente automaticamente (${attempt}/${max})...`
          ),
      });
      if (!ok) {
        setErrorMsg(body.error || "Não foi possível extrair os tópicos.");
        return;
      }

      setClassTitle(body.suggestedTitle || `${subject.trim()} — Turma`);
      setTopics(
        (body.topics || []).map((t, idx) => ({
          localId: `${Date.now()}-${idx}`,
          title: t.title,
          description: t.description,
          category: t.category,
          bnccCode: t.bnccCode,
          targetBloom: t.targetBloom,
        }))
      );
      setStep(2);
    } finally {
      setBusyMessage(null);
    }
  }

  function addTopic() {
    setTopics((prev) => [
      ...prev,
      {
        localId: `${Date.now()}-${prev.length}`,
        title: "Novo tópico",
        description: "",
        category: "core",
        bnccCode: null,
        targetBloom: "understand",
      },
    ]);
  }

  function updateTopic(localId: string, patch: Partial<DraftTopic>) {
    setTopics((prev) =>
      prev.map((t) => (t.localId === localId ? { ...t, ...patch } : t))
    );
  }

  function moveTopic(index: number, direction: -1 | 1) {
    setTopics((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  function removeTopic(localId: string) {
    setTopics((prev) => prev.filter((t) => t.localId !== localId));
  }

  async function handleCreateAndGenerateDiagnostic() {
    setErrorMsg(null);
    if (classTitle.trim().length < 2) {
      setErrorMsg("Informe um nome para a turma.");
      return;
    }
    if (topics.length === 0) {
      setErrorMsg("Mantenha pelo menos um tópico na lista.");
      return;
    }

    setBusyMessage("Salvando turma e elaborando questionário diagnóstico...");
    try {
      const classRes = await fetch("/api/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: classTitle.trim(),
          subject: subject.trim(),
          educationLevel: educationLevel.trim() || null,
          bnccEnabled,
          syllabusRaw: syllabusText.trim(),
          sourceFilename,
          totalLessons,
          lessonDurationMin,
          lessonsPerWeek,
          consecutiveLessons,
          topics: topics.map((t) => ({
            title: t.title.trim() || "Tópico",
            description: t.description.trim(),
            category: t.category,
            bnccCode: t.bnccCode,
            targetBloom: t.targetBloom,
          })),
        }),
      });
      const classBody = await classRes.json();
      if (!classRes.ok) {
        setErrorMsg(classBody.error || "Não foi possível criar a turma.");
        setBusyMessage(null);
        return;
      }

      const newClassId = classBody.classRecord.id as string;
      setCreatedClassId(newClassId);

      const { ok: diagOk, data: diagBody } = await fetchAiWithRetry<{
        assessment?: AssessmentRecord;
        questions?: AssessmentQuestionRecord[];
      }>({
        url: `/api/classes/${newClassId}/diagnostic/generate`,
        body: {
          questionCount: diagnosticCount,
          publishImmediately: true,
          twoStageDiagnostic: true,
          antiCheatEnabled: true,
        },
        onRetryStatus: (attempt, max) =>
          setBusyMessage(
            `Servidor ocupado — gerando diagnóstico novamente automaticamente (${attempt}/${max})...`
          ),
      });
      if (!diagOk || !diagBody.assessment) {
        setErrorMsg(
          diagBody.error ||
            "Turma criada, mas houve erro ao gerar o diagnóstico. Você pode gerar dentro da turma."
        );
        router.push(`/turmas/${newClassId}`);
        return;
      }

      setAssessment(diagBody.assessment);
      setQuestions(diagBody.questions || []);
      setStep(3);
    } catch {
      setErrorMsg("Erro ao criar turma e gerar diagnóstico.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleTogglePublish(nextOpen: boolean) {
    if (!assessment) return;
    setPublishing(true);
    try {
      const res = await fetch(`/api/assessments/${assessment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPublished: nextOpen,
          status: nextOpen ? "open" : "closed",
        }),
      });
      const body = await res.json();
      if (res.ok && body.assessment) {
        setAssessment(body.assessment);
      }
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--hairline)] pb-6">
        <div>
          <h1 className="font-editorial text-3xl font-normal text-[var(--ink-primary)]">
            Nova turma e diagnóstico inicial
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Estruture o conteúdo em segundos e libere o questionário online para os alunos.
          </p>
        </div>

        {/* Stepper */}
        <ol className="flex items-center gap-2 text-xs">
          {[
            { id: 1, label: "1. Ementa" },
            { id: 2, label: "2. Tópicos" },
            { id: 3, label: "3. Diagnóstico" },
          ].map((item) => (
            <li
              key={item.id}
              className={`rounded-lg border px-3 py-1.5 font-medium ${
                step === item.id
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : step > item.id
                    ? "border-[#B9DEC8] bg-[var(--mastery-proficient-soft)] text-[var(--mastery-proficient)]"
                    : "border-[var(--hairline)] bg-[var(--bg-card)] text-[var(--ink-muted)]"
              }`}
            >
              {item.label}
            </li>
          ))}
        </ol>
      </div>

      {errorMsg ? (
        <div className="mt-6">
          <FriendlyErrorAlert message={errorMsg} />
        </div>
      ) : null}

      {busyMessage ? (
        <div
          role="status"
          className="mt-6 rounded-xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-4 py-4 text-sm text-[var(--ink-primary)]"
        >
          {busyMessage}
        </div>
      ) : null}

      {/* STEP 1 */}
      {step === 1 ? (
        <form onSubmit={handleExtractTopics} className="mt-6 space-y-6">
          <div className="grid gap-6 rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6 md:grid-cols-2">
            <div>
              <label
                htmlFor="wiz-subject"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Disciplina ou tema principal
              </label>
              <span className="mt-0.5 block text-xs text-[var(--ink-muted)]">
                Ex: Matemática, Programação Web, Biologia Celular
              </span>
              <input
                id="wiz-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="ps-input mt-1.5"
              />
            </div>

            <div>
              <label
                htmlFor="wiz-level"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Nível de ensino (opcional)
              </label>
              <span className="mt-0.5 block text-xs text-[var(--ink-muted)]">
                Ajusta linguagem e profundidade das questões
              </span>
              <input
                id="wiz-level"
                list="education-level-options"
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                className="ps-input mt-1.5"
              />
              <datalist id="education-level-options">
                {EDUCATION_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="wiz-lessons"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Quantidade prevista de aulas
              </label>
              <input
                id="wiz-lessons"
                type="number"
                min={1}
                max={120}
                value={totalLessons}
                onChange={(e) =>
                  setTotalLessons(Math.max(1, Math.min(120, Number(e.target.value) || 1)))
                }
                className="ps-input mt-1.5 font-mono-num"
              />
            </div>

            <div>
              <label
                htmlFor="wiz-duration"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Duração de cada aula (minutos)
              </label>
              <input
                id="wiz-duration"
                type="number"
                min={15}
                max={240}
                value={lessonDurationMin}
                onChange={(e) =>
                  setLessonDurationMin(
                    Math.max(15, Math.min(240, Number(e.target.value) || 50))
                  )
                }
                className="ps-input mt-1.5 font-mono-num"
              />
            </div>

            <div>
              <label
                htmlFor="wiz-per-week"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Aulas por semana nesta turma
              </label>
              <input
                id="wiz-per-week"
                type="number"
                min={1}
                max={20}
                value={lessonsPerWeek}
                onChange={(e) =>
                  setLessonsPerWeek(
                    Math.max(1, Math.min(20, Number(e.target.value) || 2))
                  )
                }
                className="ps-input mt-1.5 font-mono-num"
              />
            </div>

            <div>
              <label
                htmlFor="wiz-consecutive"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Aulas seguidas por encontro (geminadas)
              </label>
              <input
                id="wiz-consecutive"
                type="number"
                min={1}
                max={6}
                value={consecutiveLessons}
                onChange={(e) =>
                  setConsecutiveLessons(
                    Math.max(1, Math.min(6, Number(e.target.value) || 1))
                  )
                }
                className="ps-input mt-1.5 font-mono-num"
              />
            </div>

            <div className="md:col-span-2">
              <p className="mb-2 text-sm font-medium text-[var(--ink-primary)]">
                Referência curricular
              </p>
              <SelectablePill
                selected={bnccEnabled}
                label={
                  bnccEnabled
                    ? "Alinhar códigos BNCC quando aplicável"
                    : "Incluir códigos BNCC (opcional)"
                }
                onClick={() => setBnccEnabled((v) => !v)}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="wiz-syllabus"
                  className="block text-sm font-medium text-[var(--ink-primary)]"
                >
                  Ementa, plano de ensino ou lista de conteúdos
                </label>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Cole o texto direto ou envie um arquivo PDF, DOCX, TXT ou MD (até 4 MB).
                </p>
              </div>
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-raised)]">
                <FileUp className="h-4 w-4" strokeWidth={1.5} />
                <span>
                  {extractingFile ? "Lendo arquivo..." : "Enviar PDF / DOCX"}
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={handleFileSelect}
                  disabled={extractingFile}
                  className="visually-hidden"
                />
              </label>
            </div>

            {sourceFilename ? (
              <p className="mt-2 text-xs text-[var(--accent)]">
                Arquivo carregado: {sourceFilename}
              </p>
            ) : null}

            <textarea
              id="wiz-syllabus"
              rows={8}
              required
              value={syllabusText}
              onChange={(e) => setSyllabusText(e.target.value)}
              placeholder="Exemplo: Funções afim e quadrática, leitura de gráficos, sistemas lineares e resolução de problemas contextualizados..."
              className="ps-input mt-3 resize-y"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={Boolean(busyMessage) || extractingFile}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <span>Extrair tópicos e pré-requisitos</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </form>
      ) : null}

      {/* STEP 2 */}
      {step === 2 ? (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6 md:grid-cols-3">
            <div className="md:col-span-2">
              <label
                htmlFor="wiz-class-title"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Nome da turma
              </label>
              <input
                id="wiz-class-title"
                type="text"
                value={classTitle}
                onChange={(e) => setClassTitle(e.target.value)}
                className="ps-input mt-1.5"
              />
            </div>

            <div>
              <label
                htmlFor="wiz-diag-count"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Questões no diagnóstico
              </label>
              <input
                id="wiz-diag-count"
                type="number"
                min={4}
                max={20}
                value={diagnosticCount}
                onChange={(e) =>
                  setDiagnosticCount(
                    Math.max(4, Math.min(20, Number(e.target.value) || 10))
                  )
                }
                className="ps-input mt-1.5 font-mono-num"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-medium text-[var(--ink-primary)]">
                  Tópicos e pré-requisitos identificados ({topics.length})
                </h2>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Ajuste categorias ou adicione itens antes de gerar o diagnóstico.
                </p>
              </div>
              <button
                type="button"
                onClick={addTopic}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Adicionar tópico</span>
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {topics.map((topic, index) => (
                <div
                  key={topic.localId}
                  className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["prerequisite", "core", "complementary"] as TopicCategory[]).map(
                        (cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => updateTopic(topic.localId, { category: cat })}
                            className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                              topic.category === cat
                                ? "border-[var(--accent)] bg-[var(--accent)] font-medium text-white"
                                : "border-[var(--hairline)] bg-[var(--bg-card)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                            }`}
                          >
                            {topic.category === cat ? "✓ " : "+ "}
                            {CATEGORY_LABELS[cat]}
                          </button>
                        )
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <select
                        aria-label="Nível de Bloom"
                        value={topic.targetBloom}
                        onChange={(e) =>
                          updateTopic(topic.localId, {
                            targetBloom: e.target.value as BloomLevel,
                          })
                        }
                        className="rounded-md border border-[var(--hairline)] bg-[var(--bg-card)] px-2 py-1 text-xs text-[var(--ink-secondary)]"
                      >
                        {(Object.keys(BLOOM_LABELS) as BloomLevel[]).map((b) => (
                          <option key={b} value={b}>
                            {BLOOM_LABELS[b]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label="Mover para cima"
                        onClick={() => moveTopic(index, -1)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        aria-label="Mover para baixo"
                        onClick={() => moveTopic(index, 1)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        aria-label="Remover tópico"
                        onClick={() => removeTopic(topic.localId)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 md:grid-cols-3">
                    <input
                      type="text"
                      value={topic.title}
                      onChange={(e) =>
                        updateTopic(topic.localId, { title: e.target.value })
                      }
                      aria-label="Título do tópico"
                      className="ps-input md:col-span-2"
                    />
                    <input
                      type="text"
                      value={topic.bnccCode || ""}
                      onChange={(e) =>
                        updateTopic(topic.localId, {
                          bnccCode: e.target.value.trim() || null,
                        })
                      }
                      placeholder="Código BNCC (opcional)"
                      aria-label="Código BNCC"
                      className="ps-input font-mono-num text-xs"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={topic.description}
                    onChange={(e) =>
                      updateTopic(topic.localId, { description: e.target.value })
                    }
                    placeholder="O que o aluno precisa saber neste tópico"
                    aria-label="Descrição do tópico"
                    className="ps-input mt-2 text-sm"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
              <span>Voltar</span>
            </button>
            <button
              type="button"
              disabled={Boolean(busyMessage)}
              onClick={handleCreateAndGenerateDiagnostic}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <Check className="h-4 w-4" strokeWidth={1.5} />
              <span>Gerar questionário diagnóstico</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* STEP 3 */}
      {step === 3 && assessment && createdClassId ? (
        <div className="mt-6 space-y-6">
          <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[var(--accent)]">
                  Diagnóstico pronto e publicado
                </p>
                <h2 className="mt-1 font-editorial text-2xl font-normal text-[var(--ink-primary)]">
                  {assessment.title}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Compartilhe o link ou QR Code com a sala. Conforme os alunos responderem, o painel de dificuldades da turma será atualizado.
                </p>
              </div>
              <SelectablePill
                selected={assessment.status === "open"}
                label={
                  publishing
                    ? "Atualizando..."
                    : assessment.status === "open"
                      ? "Recebendo respostas"
                      : "Fechado para respostas"
                }
                onClick={() => handleTogglePublish(assessment.status !== "open")}
              />
            </div>

            <div className="mt-5">
              <QrCodeBox shareCode={assessment.share_code} />
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
            <div
              role="tablist"
              aria-label="Visualização do diagnóstico"
              className="flex items-center gap-6 border-b border-[var(--hairline)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={step3Tab === "editor"}
                onClick={() => setStep3Tab("editor")}
                className="ps-nav-tab pb-3 text-sm text-[var(--ink-secondary)]"
              >
                Resumo das questões ({questions.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={step3Tab === "preview"}
                onClick={() => setStep3Tab("preview")}
                className="ps-nav-tab pb-3 text-sm text-[var(--ink-secondary)]"
              >
                Prévia em tempo real (visão do aluno)
              </button>
            </div>

            {step3Tab === "editor" ? (
              <div className="mt-4 space-y-3">
                {questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                      <span className="font-mono-num">
                        Questão {idx + 1} ·{" "}
                        {q.question_type === "multiple_choice"
                          ? "Objetiva"
                          : "Dissertativa"}
                      </span>
                      <span>Bloom: {BLOOM_LABELS[q.bloom_level]}</span>
                    </div>
                    <p className="mt-2 text-sm font-medium text-[var(--ink-primary)]">
                      <MathText text={q.prompt} />
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-[var(--hairline)] bg-[var(--bg-page)] p-6">
                <p className="text-xs text-[var(--ink-muted)]">
                  Prévia exata da tela do aluno (sem gabarito ou critérios de correção)
                </p>
                <h3 className="mt-2 font-editorial text-xl text-[var(--ink-primary)]">
                  {assessment.title}
                </h3>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  {assessment.instructions}
                </p>
                <div className="mt-4 space-y-4">
                  {questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
                    >
                      <p className="text-sm font-medium text-[var(--ink-primary)]">
                        {idx + 1}. <MathText text={q.prompt} />
                      </p>
                      {q.question_type === "multiple_choice" &&
                      Array.isArray(q.options) ? (
                        <div className="mt-3 space-y-2">
                          {q.options.map((opt, optIdx) => (
                            <div
                              key={optIdx}
                              className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--ink-secondary)]"
                            >
                              {String.fromCharCode(65 + optIdx)}){" "}
                              <MathText text={opt.label} />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="mt-3 h-20 rounded-lg border border-dashed border-[var(--hairline-strong)] bg-[var(--bg-card)] p-3 text-xs text-[var(--ink-muted)]">
                          Campo de resposta dissertativa do aluno
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => router.push(`/turmas/${createdClassId}`)}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              <span>Abrir painel completo da turma</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
