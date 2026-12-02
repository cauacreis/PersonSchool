"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { BrandMark } from "@/components/layout/app-header";
import { ResendConfirmationButton } from "@/components/auth/resend-confirmation-button";
import { useFormValidationSync } from "@/components/ui/form-aria-sync";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const formRef = useRef<HTMLFormElement>(null);
  useFormValidationSync(formRef);

  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "link_invalido") {
      queueMicrotask(() => {
        if (active) {
          setErrorMsg(
            "O link de confirmação expirou ou já foi utilizado. Tente entrar com seu e-mail e senha ou solicite um novo link."
          );
        }
      });
    }
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setUnconfirmedEmail(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        const errorCode = (error as { code?: string }).code;
        if (
          errorCode === "email_not_confirmed" ||
          /email not confirmed/i.test(error.message)
        ) {
          setUnconfirmedEmail(email.trim());
          setErrorMsg(
            "Seu e-mail ainda não foi confirmado. Abra o link enviado para sua caixa de entrada ou reenvie abaixo."
          );
        } else {
          setErrorMsg("E-mail ou senha incorretos.");
        }
        setLoading(false);
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const nextPath = params.get("next");
      const safeTarget =
        nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/dashboard";

      router.push(safeTarget);
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Não foi possível entrar no momento."
      );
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
          Entrar no painel do professor
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Acesse suas turmas, diagnósticos e planejamentos.
        </p>

        {errorMsg ? (
          <div className="mt-4 space-y-3">
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[#E9BEBA] bg-[var(--mastery-critical-soft)] px-3 py-2.5 text-sm text-[var(--mastery-critical)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{errorMsg}</span>
            </div>
            {unconfirmedEmail ? (
              <ResendConfirmationButton email={unconfirmedEmail} />
            ) : null}
          </div>
        ) : null}

        <form ref={formRef} onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-[var(--ink-primary)]"
            >
              E-mail
            </label>
            <span
              id="login-email-hint"
              className="mt-0.5 block text-xs text-[var(--ink-muted)]"
            >
              Formato: nome@escola.com.br
            </span>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setUnconfirmedEmail(null);
              }}
              aria-describedby="login-email-hint"
              data-error="login-email-error"
              className="ps-input mt-1.5"
            />
            <div id="login-email-error" className="field-error-msg">
              Informe um endereço de e-mail válido.
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-[var(--ink-primary)]"
              >
                Senha
              </label>
              <Link
                href="/recuperar-senha"
                className="text-xs text-[var(--accent)] hover:underline"
              >
                Esqueci a senha
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              required
              minLength={8}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-error="login-password-error"
              className="ps-input mt-1.5"
            />
            <div id="login-password-error" className="field-error-msg">
              Informe sua senha com pelo menos 8 caracteres.
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {loading ? "Entrando..." : "Entrar"}
          </button>
        </form>

        <p className="mt-6 border-t border-[var(--hairline)] pt-4 text-center text-sm text-[var(--ink-secondary)]">
          Ainda não tem conta?{" "}
          <Link href="/cadastro" className="font-medium text-[var(--accent)] hover:underline">
            Criar conta gratuita
          </Link>
        </p>
      </div>
    </div>
  );
}
