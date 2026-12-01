"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";

export function StudentCodeEntry({ compact = false }: { compact?: boolean }) {
  const [code, setCode] = useState("");
  const router = useRouter();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!cleaned) return;
    router.push(`/a/${cleaned}`);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`${compact ? "mt-0" : "mt-6"} flex flex-col gap-2 sm:flex-row sm:items-center`}
    >
      <label htmlFor="student-share-code" className="visually-hidden">
        Código da avaliação
      </label>
      <input
        id="student-share-code"
        type="text"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        placeholder="Código da sala (ex: PS7K4M9Q)"
        maxLength={16}
        className="ps-input h-12 font-mono-num uppercase sm:w-60"
      />
      <button
        type="submit"
        className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-raised)]"
      >
        <span>Responder avaliação</span>
        <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
      </button>
    </form>
  );
}
