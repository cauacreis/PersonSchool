"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  BookOpen,
  Copy,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { MasteryBadge } from "@/components/ui/mastery-margin";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { CLASS_STATUS_LABELS, formatDateBR } from "@/lib/utils";
import type { ClassRecord, MasteryBand } from "@/types/domain";

export interface DashboardClassItem {
  cls: ClassRecord;
  studentCount: number;
  detailedLessons: number;
  plannedLessons: number;
  avgPct: number | null;
  band: MasteryBand | "unmeasured";
}

export function DashboardClassGrid({
  initialItems,
}: {
  initialItems: DashboardClassItem[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [filter, setFilter] = useState<"active" | "archived" | "all">("active");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DashboardClassItem | null>(
    null
  );
  const [editTarget, setEditTarget] = useState<DashboardClassItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editLevel, setEditLevel] = useState("");
  const [editTotalLessons, setEditTotalLessons] = useState(12);
  const [editDurationMin, setEditDurationMin] = useState(50);
  const [editLessonsPerWeek, setEditLessonsPerWeek] = useState(2);
  const [editConsecutiveLessons, setEditConsecutiveLessons] = useState(1);
  const [editError, setEditError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function openEditModal(item: DashboardClassItem) {
    setEditTarget(item);
    setEditTitle(item.cls.title);
    setEditSubject(item.cls.subject);
    setEditLevel(item.cls.education_level || "");
    setEditTotalLessons(item.cls.total_lessons);
    setEditDurationMin(item.cls.lesson_duration_min);
    setEditLessonsPerWeek(item.cls.lessons_per_week ?? 2);
    setEditConsecutiveLessons(item.cls.consecutive_lessons ?? 1);
    setEditError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    if (editTitle.trim().length < 2 || editSubject.trim().length < 2) {
      setEditError("Informe nome da turma e disciplina com pelo menos 2 caracteres.");
      return;
    }

    setBusyId(editTarget.cls.id);
    setEditError(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/classes/${editTarget.cls.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          subject: editSubject.trim(),
          educationLevel: editLevel.trim() || null,
          totalLessons: Math.max(1, Math.min(120, Number(editTotalLessons) || 12)),
          lessonDurationMin: Math.max(15, Math.min(240, Number(editDurationMin) || 50)),
          lessonsPerWeek: Math.max(1, Math.min(20, Number(editLessonsPerWeek) || 2)),
          consecutiveLessons: Math.max(1, Math.min(6, Number(editConsecutiveLessons) || 1)),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.classRecord) {
        setEditError(body.error || "Não foi possível salvar as alterações da turma.");
        return;
      }
      setItems((prev) =>
        prev.map((i) =>
          i.cls.id === editTarget.cls.id ? { ...i, cls: body.classRecord } : i
        )
      );
      setEditTarget(null);
      router.refresh();
    } catch {
      setEditError("Erro de rede ao salvar as alterações.");
    } finally {
      setBusyId(null);
    }
  }

  const visibleItems = items.filter((item) => {
    if (filter === "active") return item.cls.status !== "archived";
    if (filter === "archived") return item.cls.status === "archived";
    return true;
  });

  const archivedCount = items.filter(
    (i) => i.cls.status === "archived"
  ).length;

  async function handleDuplicate(classId: string) {
    setBusyId(classId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/classes/${classId}/duplicate`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok || !body.classRecord) {
        setErrorMsg(body.error || "Não foi possível duplicar a turma.");
        return;
      }
      const source = items.find((i) => i.cls.id === classId);
      setItems((prev) => [
        {
          cls: body.classRecord as ClassRecord,
          studentCount: 0,
          detailedLessons: source?.detailedLessons ?? 0,
          plannedLessons: source?.plannedLessons ?? 0,
          avgPct: null,
          band: "unmeasured",
        },
        ...prev,
      ]);
      router.refresh();
    } catch {
      setErrorMsg("Erro de rede ao duplicar a turma.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleArchive(item: DashboardClassItem) {
    const nextStatus =
      item.cls.status === "archived" ? "active" : "archived";
    setBusyId(item.cls.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/classes/${item.cls.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const body = await res.json();
      if (!res.ok || !body.classRecord) {
        setErrorMsg(body.error || "Não foi possível atualizar a turma.");
        return;
      }
      setItems((prev) =>
        prev.map((i) =>
          i.cls.id === item.cls.id ? { ...i, cls: body.classRecord } : i
        )
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.cls.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/classes/${deleteTarget.cls.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setErrorMsg("Não foi possível excluir a turma.");
        return;
      }
      setItems((prev) =>
        prev.filter((i) => i.cls.id !== deleteTarget.cls.id)
      );
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--hairline-strong)] bg-[var(--bg-card)] p-12 text-center">
        <BookOpen
          className="mx-auto h-8 w-8 text-[var(--ink-muted)]"
          strokeWidth={1.5}
        />
        <h2 className="mt-4 text-lg font-medium text-[var(--ink-primary)]">
          Nenhuma turma criada ainda
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
          Informe uma ementa ou tema de estudo para gerar o diagnóstico inicial da turma e montar todo o semestre.
        </p>
        <Link
          href="/turmas/nova"
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          <span>Criar primeira turma</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {errorMsg ? (
        <p className="rounded-xl border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] px-4 py-2.5 text-sm text-[var(--mastery-critical)]">
          {errorMsg}
        </p>
      ) : null}

      {archivedCount > 0 ? (
        <div
          role="tablist"
          aria-label="Filtrar turmas"
          className="flex items-center gap-4 border-b border-[var(--hairline)]"
        >
          {(
            [
              { key: "active", label: `Ativas (${items.length - archivedCount})` },
              { key: "archived", label: `Arquivadas (${archivedCount})` },
              { key: "all", label: `Todas (${items.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={filter === t.key}
              onClick={() => setFilter(t.key)}
              className="ps-nav-tab pb-2.5 text-xs text-[var(--ink-secondary)]"
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : null}

      {visibleItems.length === 0 ? (
        <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--ink-muted)]">
          Nenhuma turma nesta visualização.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleItems.map((item) => {
            const isBusy = busyId === item.cls.id;
            const isArchived = item.cls.status === "archived";

            return (
              <div
                key={item.cls.id}
                className="mastery-margin group flex flex-col justify-between rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5 transition-colors hover:border-[var(--hairline-strong)] hover:bg-[var(--bg-surface)]"
                data-band={item.band}
              >
                <Link href={`/turmas/${item.cls.id}`} className="block">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      {item.cls.subject}
                      {item.cls.education_level
                        ? ` · ${item.cls.education_level}`
                        : ""}
                    </span>
                    <span className="rounded bg-[var(--bg-raised)] px-2 py-0.5 text-xs text-[var(--ink-secondary)]">
                      {CLASS_STATUS_LABELS[item.cls.status]}
                    </span>
                  </div>

                  <h2 className="mt-2 text-lg font-medium text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                    {item.cls.title}
                  </h2>

                  <div className="mt-3">
                    <MasteryBadge band={item.band} scorePct={item.avgPct} />
                  </div>
                </Link>

                <div className="mt-5 space-y-2 border-t border-[var(--hairline)] pt-3">
                  <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
                    <div className="flex items-center gap-4 font-mono-num">
                      <span>{item.studentCount} alunos</span>
                      <span>
                        {item.detailedLessons}/{item.cls.total_lessons} aulas
                      </span>
                    </div>
                    <Link
                      href={`/turmas/${item.cls.id}`}
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                    >
                      <span>Abrir</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Link>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Atualizada em {formatDateBR(item.cls.updated_at)}
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditModal(item)}
                        title="Editar turma"
                        aria-label="Editar turma"
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDuplicate(item.cls.id)}
                        title="Duplicar turma e plano"
                        aria-label="Duplicar turma"
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:opacity-50"
                      >
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleArchive(item)}
                        title={
                          isArchived ? "Reativar turma" : "Arquivar turma"
                        }
                        aria-label={
                          isArchived ? "Reativar turma" : "Arquivar turma"
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:opacity-50"
                      >
                        {isArchived ? (
                          <ArchiveRestore
                            className="h-3.5 w-3.5"
                            strokeWidth={1.5}
                          />
                        ) : (
                          <Archive className="h-3.5 w-3.5" strokeWidth={1.5} />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(item)}
                        title="Excluir turma"
                        aria-label="Excluir turma"
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--hairline)] bg-[var(--bg-surface)] text-[var(--mastery-critical)] hover:bg-[var(--mastery-critical-soft)] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={Boolean(editTarget)}
        onClose={() => !busyId && setEditTarget(null)}
        title="Editar turma"
        description={
          editTarget
            ? `Ajuste rápido de "${editTarget.cls.title}" ou acesse uma seção da turma.`
            : undefined
        }
        size="lg"
        preventBackdropDismiss={Boolean(busyId)}
      >
        {editTarget ? (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            {editError ? (
              <p className="rounded-xl border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] px-3 py-2 text-xs text-[var(--mastery-critical)]">
                {editError}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2 border-b border-[var(--hairline)] pb-3">
              <Link
                href={`/turmas/${editTarget.cls.id}`}
                className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
              >
                Diagnóstico
              </Link>
              <Link
                href={`/turmas/${editTarget.cls.id}/roadmap`}
                className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
              >
                Plano de aulas
              </Link>
              <Link
                href={`/turmas/${editTarget.cls.id}/avaliacoes`}
                className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
              >
                Avaliações
              </Link>
              <Link
                href={`/turmas/${editTarget.cls.id}/configuracoes`}
                className="rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]"
              >
                Configurações e ementa →
              </Link>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Nome da turma
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="ps-input mt-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Disciplina
                </label>
                <input
                  type="text"
                  required
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="ps-input mt-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Nível / Série
                </label>
                <input
                  type="text"
                  value={editLevel}
                  onChange={(e) => setEditLevel(e.target.value)}
                  placeholder="Ex: Ensino Médio"
                  className="ps-input mt-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Total de aulas
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={editTotalLessons}
                  onChange={(e) => setEditTotalLessons(Number(e.target.value) || 12)}
                  className="ps-input mt-1 font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Duração da aula (min)
                </label>
                <input
                  type="number"
                  min={15}
                  max={240}
                  value={editDurationMin}
                  onChange={(e) => setEditDurationMin(Number(e.target.value) || 50)}
                  className="ps-input mt-1 font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Aulas por semana
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={editLessonsPerWeek}
                  onChange={(e) => setEditLessonsPerWeek(Number(e.target.value) || 2)}
                  className="ps-input mt-1 font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)]">
                  Aulas seguidas por encontro
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={editConsecutiveLessons}
                  onChange={(e) => setEditConsecutiveLessons(Number(e.target.value) || 1)}
                  className="ps-input mt-1 font-mono-num text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setEditTarget(null)}
                className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={Boolean(busyId)}
                className="h-9 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {busyId === editTarget.cls.id ? "Salvando..." : "Salvar alterações"}
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => !busyId && setDeleteTarget(null)}
        title="Excluir turma permanentemente"
        description={
          deleteTarget
            ? `Tem certeza que deseja excluir "${deleteTarget.cls.title}"? Todos os tópicos, diagnósticos, entregas de alunos, planos e aulas serão removidos.`
            : undefined
        }
        preventBackdropDismiss={Boolean(busyId)}
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={Boolean(busyId)}
            onClick={() => setDeleteTarget(null)}
            className="h-9 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={Boolean(busyId)}
            onClick={() => void handleConfirmDelete()}
            className="h-9 rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
          >
            {busyId ? "Excluindo..." : "Confirmar exclusão"}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
