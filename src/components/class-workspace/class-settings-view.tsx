"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Plus, Save, Trash2 } from "lucide-react";
import { SelectablePill } from "@/components/ui/mastery-margin";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { BLOOM_LABELS, CATEGORY_LABELS } from "@/lib/utils";
import type {
  BloomLevel,
  ClassRecord,
  TopicCategory,
  TopicRecord,
} from "@/types/domain";

export function ClassSettingsView({
  initialClass,
  initialTopics,
}: {
  initialClass: ClassRecord;
  initialTopics: TopicRecord[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialClass.title);
  const [subject, setSubject] = useState(initialClass.subject);
  const [educationLevel, setEducationLevel] = useState(
    initialClass.education_level || ""
  );
  const [bnccEnabled, setBnccEnabled] = useState(initialClass.bncc_enabled);
  const [totalLessons, setTotalLessons] = useState(initialClass.total_lessons);
  const [durationMin, setDurationMin] = useState(
    initialClass.lesson_duration_min
  );
  const [lessonsPerWeek, setLessonsPerWeek] = useState(
    initialClass.lessons_per_week ?? 2
  );
  const [consecutiveLessons, setConsecutiveLessons] = useState(
    initialClass.consecutive_lessons ?? 1
  );
  const [syllabusRaw, setSyllabusRaw] = useState(initialClass.syllabus_raw);
  const [topics, setTopics] = useState(initialTopics);

  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusyMsg("Salvando configurações e tópicos...");
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const classRes = await fetch(`/api/classes/${initialClass.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          subject: subject.trim(),
          educationLevel: educationLevel.trim() || null,
          bnccEnabled,
          totalLessons,
          lessonDurationMin: durationMin,
          lessonsPerWeek,
          consecutiveLessons,
          syllabusRaw,
        }),
      });
      if (!classRes.ok) {
        const err = await classRes.json().catch(() => ({}));
        setErrorMsg(err.error || "Erro ao salvar turma.");
        return;
      }

      const topicsRes = await fetch(`/api/classes/${initialClass.id}/topics`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topics: topics.map((t) => ({
            id: t.id,
            title: t.title,
            description: t.description,
            category: t.category,
            bnccCode: t.bncc_code,
            targetBloom: t.target_bloom,
          })),
        }),
      });
      if (!topicsRes.ok) {
        const err = await topicsRes.json().catch(() => ({}));
        setErrorMsg(err.error || "Erro ao salvar tópicos.");
        return;
      }
      const topicsBody = await topicsRes.json();
      setTopics(topicsBody.topics || []);
      setNoticeMsg("Configurações da turma atualizadas.");
      router.refresh();
    } finally {
      setBusyMsg(null);
    }
  }

  async function handleDeleteClass() {
    setBusyMsg("Excluindo turma...");
    try {
      const res = await fetch(`/api/classes/${initialClass.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        router.push("/dashboard");
        router.refresh();
      } else {
        setErrorMsg("Não foi possível excluir a turma.");
      }
    } finally {
      setBusyMsg(null);
    }
  }

  return (
    <div className="max-w-4xl space-y-8">
      {errorMsg ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] px-4 py-3 text-sm text-[var(--mastery-critical)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {busyMsg || noticeMsg ? (
        <div
          role="status"
          className="rounded-xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--ink-primary)]"
        >
          {busyMsg || noticeMsg}
        </div>
      ) : null}

      <form onSubmit={handleSaveSettings} className="space-y-6">
        <section className="grid gap-4 rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6 md:grid-cols-2">
          <div className="md:col-span-2">
            <h2 className="font-editorial text-xl font-normal text-[var(--ink-primary)]">
              Dados da turma
            </h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)]">
              Nome da turma
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="ps-input mt-1"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)]">
              Disciplina
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="ps-input mt-1"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)]">
              Nível de ensino
            </label>
            <input
              type="text"
              value={educationLevel}
              onChange={(e) => setEducationLevel(e.target.value)}
              className="ps-input mt-1"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                Total de aulas
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={totalLessons}
                onChange={(e) => setTotalLessons(Number(e.target.value) || 16)}
                className="ps-input mt-1 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                Minutos / aula
              </label>
              <input
                type="number"
                min={15}
                max={240}
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value) || 50)}
                className="ps-input mt-1 font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:col-span-2">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                Aulas por semana
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={lessonsPerWeek}
                onChange={(e) =>
                  setLessonsPerWeek(
                    Math.max(1, Math.min(20, Number(e.target.value) || 2))
                  )
                }
                className="ps-input mt-1 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                Aulas seguidas por encontro (geminadas)
              </label>
              <input
                type="number"
                min={1}
                max={6}
                value={consecutiveLessons}
                onChange={(e) =>
                  setConsecutiveLessons(
                    Math.max(1, Math.min(6, Number(e.target.value) || 1))
                  )
                }
                className="ps-input mt-1 font-mono-num"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <SelectablePill
              selected={bnccEnabled}
              label="Alinhar códigos BNCC quando aplicável"
              onClick={() => setBnccEnabled((v) => !v)}
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[var(--ink-muted)]">
              Ementa / Conteúdo base
            </label>
            <textarea
              rows={5}
              value={syllabusRaw}
              onChange={(e) => setSyllabusRaw(e.target.value)}
              className="ps-input mt-1 text-sm"
            />
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-editorial text-xl font-normal text-[var(--ink-primary)]">
              Tópicos estruturados ({topics.length})
            </h2>
            <button
              type="button"
              onClick={() =>
                setTopics((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    class_id: initialClass.id,
                    title: "Novo tópico",
                    description: "",
                    category: "core",
                    bncc_code: null,
                    target_bloom: "understand",
                    order_index: prev.length,
                    created_at: new Date().toISOString(),
                  },
                ])
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Adicionar tópico</span>
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {topics.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div className="grid gap-3 md:grid-cols-4">
                  <input
                    type="text"
                    value={t.title}
                    onChange={(e) =>
                      setTopics((prev) =>
                        prev.map((item) =>
                          item.id === t.id
                            ? { ...item, title: e.target.value }
                            : item
                        )
                      )
                    }
                    className="ps-input md:col-span-2 text-sm"
                  />
                  <select
                    value={t.category}
                    onChange={(e) =>
                      setTopics((prev) =>
                        prev.map((item) =>
                          item.id === t.id
                            ? {
                                ...item,
                                category: e.target.value as TopicCategory,
                              }
                            : item
                        )
                      )
                    }
                    className="ps-input text-xs"
                  >
                    {(Object.keys(CATEGORY_LABELS) as TopicCategory[]).map(
                      (c) => (
                        <option key={c} value={c}>
                          {CATEGORY_LABELS[c]}
                        </option>
                      )
                    )}
                  </select>
                  <div className="flex items-center gap-2">
                    <select
                      value={t.target_bloom}
                      onChange={(e) =>
                        setTopics((prev) =>
                          prev.map((item) =>
                            item.id === t.id
                              ? {
                                  ...item,
                                  target_bloom: e.target.value as BloomLevel,
                                }
                              : item
                          )
                        )
                      }
                      className="ps-input text-xs"
                    >
                      {(Object.keys(BLOOM_LABELS) as BloomLevel[]).map((b) => (
                        <option key={b} value={b}>
                          {BLOOM_LABELS[b]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label="Remover tópico"
                      onClick={() =>
                        setTopics((prev) =>
                          prev.filter((item) => item.id !== t.id)
                        )
                      }
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline)] text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)]"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E9BEBA] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)]"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            <span>Excluir turma</span>
          </button>

          <button
            type="submit"
            disabled={Boolean(busyMsg)}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <Save className="h-4 w-4" strokeWidth={1.5} />
            <span>Salvar configurações</span>
          </button>
        </div>
      </form>

      <ModalDialog
        open={confirmDelete}
        onClose={() => !busyMsg && setConfirmDelete(false)}
        title="Excluir esta turma"
        description="Todos os tópicos, diagnósticos, entregas de alunos, roadmap e aulas desta turma serão removidos."
        preventBackdropDismiss={Boolean(busyMsg)}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setConfirmDelete(false)}
            className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={Boolean(busyMsg)}
            onClick={handleDeleteClass}
            className="h-9 rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90"
          >
            Confirmar exclusão
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
