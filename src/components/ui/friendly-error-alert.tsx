"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";

interface FriendlyErrorAlertProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function FriendlyErrorAlert({
  message,
  onRetry,
  retryLabel = "Tentar novamente",
}: FriendlyErrorAlertProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] px-4 py-3 text-sm text-[var(--mastery-critical)]"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
        <div className="space-y-0.5">
          <p className="font-medium">Não foi possível concluir agora</p>
          <p className="text-xs leading-relaxed opacity-90">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#D89A94] bg-white px-3 text-xs font-medium text-[var(--mastery-critical)] hover:bg-[#FFF5F4]"
        >
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>{retryLabel}</span>
        </button>
      ) : null}
    </div>
  );
}
