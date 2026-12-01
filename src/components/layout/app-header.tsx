"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2"
          y="3"
          width="20"
          height="18"
          rx="4"
          stroke="#14534B"
          strokeWidth="1.75"
          fill="#FDFBF7"
        />
        <line x1="7" y1="8" x2="7" y2="16" stroke="#14534B" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="11" y1="9" x2="17" y2="9" stroke="#1F1B16" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="11" y1="12.5" x2="15" y2="12.5" stroke="#5E554A" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="11" y1="16" x2="16" y2="16" stroke="#C23B2B" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <span className="text-[17px] font-semibold tracking-tight text-[var(--ink-primary)]">
        PersonSchool
      </span>
    </span>
  );
}

export function AppHeader({
  teacherName,
  showNewClass = true,
}: {
  teacherName?: string | null;
  showNewClass?: boolean;
}) {
  const router = useRouter();

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="border-b border-[var(--hairline)] bg-[var(--bg-card)]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/dashboard"
            className="focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <BrandMark />
          </Link>
          <nav aria-label="Navegação principal" className="hidden sm:flex items-center gap-4">
            <Link
              href="/dashboard"
              className="text-sm text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
            >
              Minhas turmas
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {teacherName ? (
            <span className="hidden md:inline text-sm text-[var(--ink-muted)]">
              {teacherName}
            </span>
          ) : null}
          {showNewClass ? (
            <Link
              href="/turmas/nova"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              <span>Nova turma</span>
            </Link>
          ) : null}
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-raised)] hover:text-[var(--ink-primary)]"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.5} />
            <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
      </div>
    </header>
  );
}
