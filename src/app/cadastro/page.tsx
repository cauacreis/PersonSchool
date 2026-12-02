"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Check } from "lucide-react";
import { BrandMark } from "@/components/layout/app-header";
import { ResendConfirmationButton } from "@/components/auth/resend-confirmation-button";
import { useFormValidationSync } from "@/components/ui/form-aria-sync";
import { createClient } from "@/lib/supabase/client";

function evaluatePasswordStrength(pw: string) {
  const checks = {
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /\d/.test(pw),
    symbol: /[\W_]/.test(pw),
  };
  const score = Object.values(checks).filter(Boolean).length;
  return { checks, score };
}

export default function CadastroPage() {
  const formRef = useRef<HTMLFormElement>(null);
  useFormValidationSync(formRef);

  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState("");

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);

    if (!acceptedTerms) {
      setErrorMsg("Confirme os termos de uso e privacidade para continuar.");
      return;
    }

    if (strength.score < 5) {
      setErrorMsg("A senha precisa atender a todos os cinco requisitos listados.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fdashboard`,
          data: {
            full_name: fullName.trim(),
            accepted_terms_at: new Date().toISOString(),
          },
        },
      });

      if (error) {
        setErrorMsg(
          "Não foi possível concluir o cadastro com esses dados. Verifique o e-mail ou tente entrar."
        );
        setLoading(false);
        return;
      }

      if (data.session) {
        router.push("/dashboard");
        router.refresh();
        return;
      }

      setSubmittedEmail(email.trim());
      setNoticeMsg(
        "Conta criada. Confira seu e-mail (e a caixa de spam) para confirmar o cadastro. Se você já tinha conta com este e-mail, tente entrar direto."
      );
      setLoading(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erro ao criar conta."
      );
      setLoading(false);
    }
  }

  const strengthLabels = [
    "Muito fraca",
    "Fraca",
    "Razoável",
    "Boa",
    "Quase forte",
    "Forte",
  ];

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-[var(--bg-page)] px-6 py-12">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-8">
        <Link href="/">
          <BrandMark />
        </Link>

        <h1 className="mt-6 font-editorial text-2xl font-normal text-[var(--ink-primary)]">
          Criar conta de professor
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Configure sua primeira turma em minutos.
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

        {noticeMsg ? (
          <div
            role="status"
            className="mt-4 space-y-3 rounded-lg border border-[#B9DEC8] bg-[var(--mastery-proficient-soft)] px-3.5 py-3 text-sm text-[var(--mastery-proficient)]"
          >
            <p>{noticeMsg}</p>
            {submittedEmail ? (
              <ResendConfirmationButton
                email={submittedEmail}
                initialCooldownSec={60}
              />
            ) : null}
            <div>
              <Link
                href="/login"
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Ir para o login
              </Link>
            </div>
          </div>
        ) : null}

        <form ref={formRef} onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="signup-name"
              className="block text-sm font-medium text-[var(--ink-primary)]"
            >
              Nome completo
            </label>
            <input
              id="signup-name"
              type="text"
              required
              minLength={2}
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              data-error="signup-name-error"
              className="ps-input mt-1.5"
            />
            <div id="signup-name-error" className="field-error-msg">
              Informe seu nome para identificar os materiais.
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-email"
              className="block text-sm font-medium text-[var(--ink-primary)]"
            >
              E-mail
            </label>
            <span
              id="signup-email-hint"
              className="mt-0.5 block text-xs text-[var(--ink-muted)]"
            >
              Formato: nome@escola.com.br
            </span>
            <input
              id="signup-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby="signup-email-hint"
              data-error="signup-email-error"
              className="ps-input mt-1.5"
            />
            <div id="signup-email-error" className="field-error-msg">
              Informe um endereço de e-mail válido.
            </div>
          </div>

          <div className="field-group">
            <label
              htmlFor="signup-password"
              className="block text-sm font-medium text-[var(--ink-primary)]"
            >
              Senha
            </label>
            <ul
              id="signup-password-rules"
              className="rules-list mt-1 space-y-1 text-xs text-[var(--ink-muted)]"
            >
              {[
                { ok: strength.checks.length, label: "Pelo menos 8 caracteres" },
                { ok: strength.checks.upper, label: "Uma letra maiúscula" },
                { ok: strength.checks.lower, label: "Uma letra minúscula" },
                { ok: strength.checks.number, label: "Um número" },
                { ok: strength.checks.symbol, label: "Um caractere especial" },
              ].map((rule) => (
                <li
                  key={rule.label}
                  className={`flex items-center gap-1.5 ${
                    rule.ok ? "text-[var(--mastery-proficient)]" : ""
                  }`}
                >
                  <Check
                    className={`h-3.5 w-3.5 ${
                      rule.ok ? "opacity-100" : "opacity-30"
                    }`}
                    strokeWidth={1.75}
                  />
                  <span>{rule.label}</span>
                </li>
              ))}
            </ul>
            <input
              id="signup-password"
              type="password"
              required
              minLength={8}
              pattern="(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[\W_]).{8,}"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby="signup-password-rules"
              data-error="signup-password-error"
              className="ps-input mt-1.5"
            />
            <div id="signup-password-error" className="field-error-msg">
              A senha não cumpre todos os requisitos listados acima.
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex flex-1 gap-1">
                {[1, 2, 3, 4, 5].map((step) => (
                  <span
                    key={step}
                    className={`h-1.5 flex-1 rounded-full ${
                      strength.score >= step
                        ? strength.score >= 5
                          ? "bg-[var(--mastery-proficient)]"
                          : strength.score >= 3
                            ? "bg-[var(--mastery-developing)]"
                            : "bg-[var(--mastery-critical)]"
                        : "bg-[var(--bg-raised)]"
                    }`}
                  />
                ))}
              </div>
              <span className="font-mono-num text-xs text-[var(--ink-muted)]">
                {strengthLabels[strength.score]}
              </span>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-[var(--hairline)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
            <input
              type="checkbox"
              required
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
            />
            <span>
              Concordo com o tratamento dos dados pedagógicos das turmas conforme a LGPD, podendo exportar ou excluir minha conta a qualquer momento.
            </span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {loading ? "Criando conta..." : "Criar conta"}
          </button>
        </form>

        <p className="mt-6 border-t border-[var(--hairline)] pt-4 text-center text-sm text-[var(--ink-secondary)]">
          Já possui conta?{" "}
          <Link href="/login" className="font-medium text-[var(--accent)] hover:underline">
            Entrar
          </Link>
        </p>
      </div>
    </div>
  );
}
