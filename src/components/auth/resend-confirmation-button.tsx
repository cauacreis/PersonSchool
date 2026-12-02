"use client";

import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function ResendConfirmationButton({
  email,
  initialCooldownSec = 0,
}: {
  email: string;
  initialCooldownSec?: number;
}) {
  const [cooldownSec, setCooldownSec] = useState(initialCooldownSec);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  async function handleResend() {
    const cleanEmail = email.trim();
    if (!cleanEmail || sending || cooldownSec > 0) return;

    setSending(true);
    setFeedback(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: cleanEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fdashboard`,
        },
      });

      if (error) {
        if (
          error.status === 429 ||
          /rate limit|over_email_send_rate_limit|for security purposes/i.test(
            error.message
          )
        ) {
          setFeedback({
            type: "error",
            text: "Limite de envios atingido no momento. Aguarde alguns minutos (ou desative a confirmação por e-mail no Supabase para testes).",
          });
        } else {
          setFeedback({
            type: "error",
            text: "Não foi possível reenviar o e-mail agora. Tente novamente em instantes.",
          });
        }
        return;
      }

      setCooldownSec(60);
      setFeedback({
        type: "ok",
        text: "Novo e-mail de confirmação enviado. Verifique também a caixa de spam.",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Não foi possível reenviar o e-mail agora. Tente novamente em instantes.",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleResend}
        disabled={sending || cooldownSec > 0}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-raised)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Mail className="h-4 w-4 shrink-0" strokeWidth={1.5} />
        <span>
          {sending
            ? "Reenviando..."
            : cooldownSec > 0
              ? `Reenviar e-mail em ${cooldownSec}s`
              : "Reenviar e-mail de confirmação"}
        </span>
      </button>

      {feedback ? (
        <p
          role={feedback.type === "error" ? "alert" : "status"}
          className={`text-xs leading-relaxed ${
            feedback.type === "error"
              ? "text-[var(--mastery-critical)]"
              : "text-[var(--mastery-proficient)]"
          }`}
        >
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}
