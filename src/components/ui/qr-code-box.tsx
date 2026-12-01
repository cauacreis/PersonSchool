"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, ExternalLink } from "lucide-react";

export function QrCodeBox({
  shareCode,
  label = "Link da turma para os alunos",
}: {
  shareCode: string;
  label?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [shareUrl, setShareUrl] = useState<string>(`/a/${shareCode}`);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const fullUrl = `${origin}/a/${shareCode}`;

    QRCode.toDataURL(fullUrl, {
      width: 220,
      margin: 1,
      color: {
        dark: "#1F1B16",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (!active) return;
        setShareUrl(fullUrl);
        setDataUrl(url);
      })
      .catch(() => {
        if (!active) return;
        setShareUrl(fullUrl);
        setDataUrl("");
      });

    return () => {
      active = false;
    };
  }, [shareCode]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  }

  return (
    <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex h-36 w-36 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline)] bg-white p-2">
          {dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={dataUrl}
              alt={`QR Code para acessar avaliação ${shareCode}`}
              className="h-32 w-32"
            />
          ) : (
            <span className="text-xs text-[var(--ink-muted)]">Gerando QR...</span>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2.5">
          <div>
            <p className="text-xs font-medium text-[var(--ink-muted)]">{label}</p>
            <p className="mt-1 font-mono-num text-lg font-medium text-[var(--ink-primary)]">
              Código: {shareCode}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-page)] px-3 py-2 text-xs text-[var(--ink-secondary)] break-all">
            {shareUrl}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" strokeWidth={1.5} />
                  <span>Link copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" strokeWidth={1.5} />
                  <span>Copiar link</span>
                </>
              )}
            </button>
            <a
              href={`/a/${shareCode}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-3.5 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-raised)]"
            >
              <ExternalLink className="h-4 w-4" strokeWidth={1.5} />
              <span>Abrir visão do aluno</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
