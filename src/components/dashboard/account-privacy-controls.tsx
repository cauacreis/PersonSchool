"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Trash2 } from "lucide-react";
import { ModalDialog } from "@/components/ui/modal-dialog";

export function AccountPrivacyControls() {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleDeleteAccount() {
    setDeleting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/account/delete", { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErrorMsg(body.error || "Não foi possível excluir a conta.");
        setDeleting(false);
        return;
      }
      setConfirmOpen(false);
      router.push("/");
      router.refresh();
    } catch {
      setErrorMsg("Falha de rede ao excluir a conta.");
      setDeleting(false);
    }
  }

  return (
    <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--hairline)] pt-6 text-sm text-[var(--ink-secondary)]">
      <div>
        <p className="font-medium text-[var(--ink-primary)]">Dados e privacidade</p>
        <p className="text-xs text-[var(--ink-muted)]">
          Exporte todas as suas turmas, diagnósticos e roteiros em JSON ou encerre sua conta.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href="/api/account/export"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-raised)]"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Exportar dados (JSON)</span>
        </a>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E9BEBA] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--mastery-critical)] transition-colors hover:bg-[var(--mastery-critical-soft)]"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Excluir conta</span>
        </button>
      </div>

      <ModalDialog
        open={confirmOpen}
        onClose={() => !deleting && setConfirmOpen(false)}
        title="Excluir conta permanentemente"
        description="Todas as turmas, diagnósticos, respostas de alunos e roteiros serão removidos de forma irreversível."
        preventBackdropDismiss={deleting}
      >
        {errorMsg ? (
          <p className="mb-3 text-sm text-[var(--mastery-critical)]">{errorMsg}</p>
        ) : null}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={deleting}
            onClick={() => setConfirmOpen(false)}
            className="inline-flex h-9 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDeleteAccount}
            className="inline-flex h-9 items-center rounded-lg bg-[var(--mastery-critical)] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
          >
            {deleting ? "Excluindo..." : "Confirmar exclusão"}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
