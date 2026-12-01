import { Check, Plus } from "lucide-react";
import { cn, MASTERY_BAND_LABELS } from "@/lib/utils";
import type { MasteryBand } from "@/types/domain";

export function MasteryBadge({
  band,
  scorePct,
}: {
  band: MasteryBand | "unmeasured";
  scorePct?: number | null;
}) {
  const styles: Record<MasteryBand | "unmeasured", string> = {
    critical:
      "bg-[var(--mastery-critical-soft)] text-[var(--mastery-critical)] border-[#E9BEBA]",
    developing:
      "bg-[var(--mastery-developing-soft)] text-[#8A5912] border-[#E7D0A7]",
    proficient:
      "bg-[var(--mastery-proficient-soft)] text-[var(--mastery-proficient)] border-[#B9DEC8]",
    unmeasured:
      "bg-[var(--bg-raised)] text-[var(--ink-muted)] border-[var(--hairline)]",
  };

  const dotColor: Record<MasteryBand | "unmeasured", string> = {
    critical: "bg-[var(--mastery-critical)]",
    developing: "bg-[var(--mastery-developing)]",
    proficient: "bg-[var(--mastery-proficient)]",
    unmeasured: "bg-[var(--ink-muted)]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium",
        styles[band]
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dotColor[band])} />
      <span>{MASTERY_BAND_LABELS[band]}</span>
      {scorePct !== undefined && scorePct !== null ? (
        <span className="font-mono-num">({Math.round(scorePct)}%)</span>
      ) : null}
    </span>
  );
}

export function SelectablePill({
  selected,
  label,
  onClick,
  disabled,
}: {
  selected: boolean;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]",
        selected
          ? "border-[var(--accent)] bg-[var(--accent)] font-medium text-white shadow-sm"
          : "border-[var(--hairline-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
        disabled && "cursor-not-allowed opacity-50"
      )}
    >
      {selected ? (
        <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      ) : (
        <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
      )}
      <span>{label}</span>
    </button>
  );
}
