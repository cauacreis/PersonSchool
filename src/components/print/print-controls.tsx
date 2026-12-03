"use client";

import Link from "next/link";
import { ArrowLeft, FileDown, Printer } from "lucide-react";

export function PrintControls({
  backHref,
  mode,
  basePath,
  allowTeacherToggle = true,
  docxHref,
  docxLabel = "Baixar .docx",
}: {
  backHref: string;
  mode: "student" | "teacher";
  basePath: string;
  allowTeacherToggle?: boolean;
  docxHref?: string;
  docxLabel?: string;
}) {
  return (
    <div className="no-print border-b border-[var(--hairline)] bg-[var(--bg-card)] px-6 py-3">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          <span>Voltar para a turma</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {allowTeacherToggle ? (
            <div className="flex rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] p-0.5 text-xs">
              <Link
                href={`${basePath}?mode=student`}
                className={`rounded-md px-3 py-1.5 font-medium ${
                  mode === "student"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                Versão Aluno
              </Link>
              <Link
                href={`${basePath}?mode=teacher`}
                className={`rounded-md px-3 py-1.5 font-medium ${
                  mode === "teacher"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-secondary)]"
                }`}
              >
                Versão Professor (Gabarito)
              </Link>
            </div>
          ) : null}

          {docxHref ? (
            <a
              href={docxHref}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
            >
              <FileDown className="h-4 w-4" strokeWidth={1.5} />
              <span>{docxLabel}</span>
            </a>
          ) : null}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <Printer className="h-4 w-4" strokeWidth={1.5} />
            <span>Imprimir / Salvar PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
