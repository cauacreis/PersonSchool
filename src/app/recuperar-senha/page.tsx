"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { BrandMark } from "@/components/layout/app-header";
import { useFormValidationSync } from "@/components/ui/form-aria-sync";
import { createClient } from "@/lib/supabase/client";
import { hasSupabasePublicEnv } from "@/lib/supabase/env";

export default function RecuperarSenhaPage() {
  const formRef = useRef<HTMLFormElement>(null);
  useFormValidationSync(formRef);

  const router = useRouter();
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const hash = window.location.hash;
    const searchParams = new URLSearchParams(window.location.search);
    const hasRecoveryQuery = searchParams.get("mode") === "recovery";
    let active = true;

    if (
      hasRecoveryQuery ||
      (hash &&
        (hash.includes("type=recovery") || hash.includes("access_token=")))
    ) {
      // Clean URL parameters / fragments after consumption
      if (hasRecoveryQuery) {
        searchParams.delete("mode");
      }
      const nextSearch = searchParams.toString();
      window.history.replaceState(
        null,
        document.title,
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`
      );
      queueMicrotask(() => {
        if (active) setIsRecoveryMode(true);
      });
    }

    if (!hasSupabasePublicEnv()) {
      return () => {
        active = false;
      };
    }

    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" && active) {
        setIsRecoveryMode(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setLoading(true);

    try {
      const supabase = createClient();
      await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/recuperar-senha?mode=recovery")}`,
      });
      // Non-enumerative message
      setStatusMsg(
        "Se o e-mail estiver cadastrado, enviaremos as instruções de redefinição nos próximos instantes."
      );
    } catch {
      setErrorMsg("Não foi possível processar a solicitação agora.");
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setErrorMsg("Link expirado ou senha fora dos requisitos mínimos.");
        setLoading(false);
        return;
      }
      setStatusMsg("Senha atualizada. Redirecionando para o painel...");
      setTimeout(() => {
        router.push("/dashboard");
      }, 1200);
    } catch {
      setErrorMsg("Não foi possível atualizar a senha.");
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-[var(--bg-page)] px-6 py-12">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-8">
        <Link href="/">
          <BrandMark />
        </Link>

        <h1 className="mt-6 font-editorial text-2xl font-normal text-[var(--ink-primary)]">
          {isRecoveryMode ? "Definir nova senha" : "Recuperar acesso"}
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          {isRecoveryMode
            ? "Escolha uma nova senha forte para sua conta."
            : "Informe seu e-mail para receber o link de redefinição."}
        </p>

        {errorMsg ? (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-lg border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] px-3 py-2.5 text-sm text-[var(--mastery-critical)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {statusMsg ? (
          <div
            role="status"
            className="mt-4 rounded-lg border border-[#B9DEC8] bg-[var(--mastery-proficient-soft)] px-3 py-2.5 text-sm text-[var(--mastery-proficient)]"
          >
            {statusMsg}
          </div>
        ) : null}

        {isRecoveryMode ? (
          <form
            ref={formRef}
            onSubmit={handleUpdatePassword}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="new-password"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Nova senha
              </label>
              <span
                id="new-pw-hint"
                className="mt-0.5 block text-xs text-[var(--ink-muted)]"
              >
                Mínimo 8 caracteres, maiúscula, minúscula, número e símbolo
              </span>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                pattern="(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[\W_]).{8,}"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                aria-describedby="new-pw-hint"
                data-error="new-pw-error"
                className="ps-input mt-1.5"
              />
              <div id="new-pw-error" className="field-error-msg">
                A senha precisa cumprir os requisitos mínimos indicados acima.
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {loading ? "Salvando..." : "Atualizar senha"}
            </button>
          </form>
        ) : (
          <form
            ref={formRef}
            onSubmit={handleRequestReset}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="reset-email"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                E-mail cadastrado
              </label>
              <input
                id="reset-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-error="reset-email-error"
                className="ps-input mt-1.5"
              />
              <div id="reset-email-error" className="field-error-msg">
                Informe um e-mail válido.
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {loading ? "Enviando..." : "Enviar link de recuperação"}
            </button>
          </form>
        )}

        <p className="mt-6 border-t border-[var(--hairline)] pt-4 text-center text-sm text-[var(--ink-secondary)]">
          <Link href="/login" className="font-medium text-[var(--accent)] hover:underline">
            Voltar para o login
          </Link>
        </p>
      </div>
    </div>
  );
}
