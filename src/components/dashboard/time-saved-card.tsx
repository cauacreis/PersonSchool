"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, SlidersHorizontal } from "lucide-react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  calculateRecoveredMinutes,
  formatRecoveredMinutes,
  type RecoveredWorkCounts,
} from "@/lib/analytics/time-saved";
import type { TimeBaseline } from "@/types/domain";

interface TimeSavedCardProps {
  monthCounts: RecoveredWorkCounts;
  totalCounts: RecoveredWorkCounts;
  initialBaseline: TimeBaseline;
}

export function TimeSavedCard({
  monthCounts,
  totalCounts,
  initialBaseline,
}: TimeSavedCardProps) {
  const router = useRouter();
  const [baseline, setBaseline] = useState<TimeBaseline>(initialBaseline);
  const [modalOpen, setModalOpen] = useState(false);

  const [lessonMin, setLessonMin] = useState(String(initialBaseline.lessonMin));
  const [assessmentMin, setAssessmentMin] = useState(
    String(initialBaseline.assessmentMin)
  );
  const [openEndedPer10Min, setOpenEndedPer10Min] = useState(
    String(initialBaseline.openEndedPer10Min)
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const monthSummary = calculateRecoveredMinutes(monthCounts, baseline);
  const totalSummary = calculateRecoveredMinutes(totalCounts, baseline);

  function openModal() {
    setLessonMin(String(baseline.lessonMin));
    setAssessmentMin(String(baseline.assessmentMin));
    setOpenEndedPer10Min(String(baseline.openEndedPer10Min));
    setErrorMsg(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);

    const payload: TimeBaseline = {
      lessonMin: Number(lessonMin) || baseline.lessonMin,
      assessmentMin: Number(assessmentMin) || baseline.assessmentMin,
      openEndedPer10Min:
        Number(openEndedPer10Min) || baseline.openEndedPer10Min,
    };

    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timeBaseline: payload }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível salvar seu ritmo.");
        return;
      }

      const saved =
        (body.profile?.time_baseline as TimeBaseline | undefined) ?? payload;
      setBaseline(saved);
      setModalOpen(false);
      router.refresh();
    } catch {
      setErrorMsg("Erro de rede ao salvar preferências.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="Tempo recuperado fora da escola"
      className="mt-6 rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-muted)]">
            <Clock className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
            <span>Seu tempo recuperado neste mês</span>
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-3">
            <p className="font-mono-num text-3xl font-medium text-[var(--accent)]">
              {monthSummary.formattedLabel}
            </p>
            {totalSummary.totalMinutes > monthSummary.totalMinutes ? (
              <span className="font-mono-num text-xs text-[var(--ink-secondary)]">
                Acumulado geral: {totalSummary.formattedLabel}
              </span>
            ) : null}
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
            {monthSummary.totalMinutes === 0
              ? "Gere uma aula, avaliação ou correção automática para acompanhar quanto tempo você poupou fora da escola."
              : "Estimativa calculada com base no ritmo que você informou gastar fazendo na mão."}
          </p>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
          <dl className="grid grid-cols-1 gap-2 text-xs sm:min-w-[272px]">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] pb-1.5">
              <dt className="text-[var(--ink-secondary)]">
                Aulas estruturadas ({monthSummary.lessonsCount})
              </dt>
              <dd className="font-mono-num font-medium text-[var(--ink-primary)]">
                {formatRecoveredMinutes(monthSummary.breakdown.lessonsMinutes)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] pb-1.5">
              <dt className="text-[var(--ink-secondary)]">
                Avaliações e listas ({monthSummary.assessmentsCount})
              </dt>
              <dd className="font-mono-num font-medium text-[var(--ink-primary)]">
                {formatRecoveredMinutes(
                  monthSummary.breakdown.assessmentsMinutes
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--ink-secondary)]">
                Dissertativas corrigidas ({monthSummary.openEndedCount})
              </dt>
              <dd className="font-mono-num font-medium text-[var(--ink-primary)]">
                {formatRecoveredMinutes(monthSummary.breakdown.gradingMinutes)}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={openModal}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-raised)]"
          >
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} />
            <span>Ajustar meu ritmo</span>
          </button>
        </div>
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Ajustar meu ritmo de referência"
        description="Informe quantos minutos você normalmente gasta fazendo cada tarefa na mão para calibrar sua estimativa."
      >
        <form onSubmit={handleSave} className="space-y-4">
          {errorMsg ? (
            <p
              role="alert"
              className="rounded-lg border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] px-3 py-2 text-xs text-[var(--mastery-critical)]"
            >
              {errorMsg}
            </p>
          ) : null}

          <div>
            <label
              htmlFor="baseline-lesson-min"
              className="block text-xs font-medium text-[var(--ink-primary)]"
            >
              Montar 1 plano de aula completo na mão (minutos)
            </label>
            <input
              id="baseline-lesson-min"
              type="number"
              min={10}
              max={240}
              required
              value={lessonMin}
              onChange={(e) => setLessonMin(e.target.value)}
              className="ps-input mt-1 font-mono-num"
            />
          </div>

          <div>
            <label
              htmlFor="baseline-assessment-min"
              className="block text-xs font-medium text-[var(--ink-primary)]"
            >
              Elaborar 1 diagnóstico, prova ou lista (minutos)
            </label>
            <input
              id="baseline-assessment-min"
              type="number"
              min={10}
              max={240}
              required
              value={assessmentMin}
              onChange={(e) => setAssessmentMin(e.target.value)}
              className="ps-input mt-1 font-mono-num"
            />
          </div>

          <div>
            <label
              htmlFor="baseline-open-ended-min"
              className="block text-xs font-medium text-[var(--ink-primary)]"
            >
              Corrigir 10 respostas dissertativas na mão (minutos)
            </label>
            <input
              id="baseline-open-ended-min"
              type="number"
              min={5}
              max={180}
              required
              value={openEndedPer10Min}
              onChange={(e) => setOpenEndedPer10Min(e.target.value)}
              className="ps-input mt-1 font-mono-num"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="inline-flex h-10 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-raised)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {saving ? "Salvando..." : "Salvar ritmo"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </section>
  );
}
