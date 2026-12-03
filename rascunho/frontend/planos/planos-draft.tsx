"use client";

import { useState } from "react";
import { ArrowRight, Building2, Check, Coins, Layers, Sparkles } from "lucide-react";

/**
 * Rascunho compacto (estilo 3 cards em 1 tela) da futura rota `/planos`.
 * Mantido isolado em `rascunho/frontend/planos/` até aprovação final.
 */
export function PlanosDraftPreview() {
  const [midTier, setMidTier] = useState<"express" | "semestre">("semestre");
  const [showBusiness, setShowBusiness] = useState(false);
  const [simulatedBalance, setSimulatedBalance] = useState(15);
  const [bizTeachers, setBizTeachers] = useState("12");
  const [bizStudents, setBizStudents] = useState("250");
  const [bizUsage, setBizUsage] = useState<"leve" | "medio" | "intenso">(
    "medio"
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const midConfig =
    midTier === "express"
      ? {
          title: "Recarga Express",
          subtitle: "Para resolver uma semana ou prova pontual",
          price: 19,
          credits: 50,
          perCredit: "0,38",
          highlight: "50 créditos (até 25 aulas rápidas com lista)",
        }
      : {
          title: "Pacote Semestre",
          subtitle: "Para 2 a 4 turmas sem pagar mensalidade",
          price: 49,
          credits: 160,
          perCredit: "0,31",
          highlight: "160 créditos (~80 aulas rápidas ou semestre completo)",
        };

  const t = Number(bizTeachers);
  const s = Number(bizStudents);
  const mult = bizUsage === "intenso" ? 1.4 : bizUsage === "leve" ? 0.75 : 1;
  const bizTier =
    t > 150 || s > 4000
      ? { label: "Rede / Secretaria", pool: 20000, ref: "R$ 1.800+/mês" }
      : t > 15 || s > 350
        ? { label: "Escola Média", pool: 5000, ref: "R$ 650–850/mês" }
        : { label: "Escola Pequena", pool: 1500, ref: "R$ 299–390/mês" };
  const suggestedPool = Math.round((bizTier.pool * mult) / 100) * 100;

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--ink-primary)] py-8 px-4">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
          <span>
            Rascunho isolado · <code className="font-mono-num">rascunho/frontend/planos/</code>
          </span>
          <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 font-mono-num font-medium text-[var(--accent)]">
            Saldo simulado: {simulatedBalance} créditos
          </span>
        </div>

        {statusMessage ? (
          <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-2.5 text-xs text-[var(--ink-primary)]">
            {statusMessage}
          </div>
        ) : null}

        {!showBusiness ? (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              {/* Card 1: Grátis */}
              <article className="flex flex-col rounded-2xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-6">
                <div className="mb-3 flex h-9 items-center justify-between">
                  <Coins className="h-6 w-6 text-[var(--ink-primary)]" strokeWidth={1.4} />
                </div>
                <h2 className="text-xl font-semibold">Grátis</h2>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Conheça o PersonSchool
                </p>

                <div className="mt-4 min-h-[48px]">
                  <span className="font-mono-num text-3xl font-semibold">R$ 0</span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setStatusMessage("Conta grátis inclui 15 créditos + provas objetivas ilimitadas.")
                  }
                  className="mt-3 h-10 w-full rounded-xl border border-[var(--hairline)] bg-[var(--bg-raised)] text-sm font-medium hover:opacity-90"
                >
                  Começar gratuitamente
                </button>
                <p className="mt-2 min-h-[16px]" />

                <hr className="my-4 border-[var(--hairline)]" />
                <ul className="space-y-2.5 text-xs text-[var(--ink-primary)]">
                  {[
                    "15 créditos iniciais para testar aulas e provas com IA",
                    "Criar turmas e editar questões na mão com Ctrl+Z",
                    "Provas objetivas online grátis (alunos ilimitados)",
                    "Mapa de Lacunas automático da turma",
                    "Impressão em PDF A4 e duplicação de turmas",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>

              {/* Card 2: Express / Semestre toggle */}
              <article className="flex flex-col rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-surface)] p-6 shadow-sm">
                <div className="mb-3 flex h-9 items-center justify-between gap-2">
                  <Sparkles className="h-6 w-6 text-[var(--ink-primary)]" strokeWidth={1.4} />
                  <div className="inline-flex rounded-full border border-[var(--hairline)] bg-[var(--bg-page)] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMidTier("express")}
                      className={`rounded-full px-2.5 py-1 ${
                        midTier === "express"
                          ? "bg-[var(--bg-surface)] font-medium shadow-xs"
                          : "text-[var(--ink-secondary)]"
                      }`}
                    >
                      Express
                    </button>
                    <button
                      type="button"
                      onClick={() => setMidTier("semestre")}
                      className={`rounded-full px-2.5 py-1 ${
                        midTier === "semestre"
                          ? "bg-[var(--bg-surface)] font-medium shadow-xs"
                          : "text-[var(--ink-secondary)]"
                      }`}
                    >
                      Semestre <span className="text-blue-600 font-semibold">· -19%</span>
                    </button>
                  </div>
                </div>

                <h2 className="text-xl font-semibold">{midConfig.title}</h2>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  {midConfig.subtitle}
                </p>

                <div className="mt-4 flex min-h-[48px] items-baseline gap-2">
                  <span className="font-mono-num text-3xl font-semibold">
                    R$ {midConfig.price}
                  </span>
                  <span className="text-[11px] leading-tight text-[var(--ink-secondary)]">
                    pagamento único · {midConfig.credits} créditos
                    <br />
                    (R$ {midConfig.perCredit} por crédito)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSimulatedBalance((prev) => prev + midConfig.credits);
                    setStatusMessage(
                      `Pix simulado: +${midConfig.credits} créditos (${midConfig.title}).`
                    );
                  }}
                  className="mt-3 h-10 w-full rounded-xl bg-[var(--ink-primary)] text-sm font-medium text-white hover:opacity-90"
                >
                  Recarregar com Pix
                </button>
                <p className="mt-2 text-center text-[11px] text-[var(--ink-muted)]">
                  Sem mensalidade · Válido por 12 meses
                </p>

                <hr className="my-4 border-[var(--hairline)]" />
                <p className="mb-2 text-xs text-[var(--ink-secondary)]">
                  Tudo do Grátis e:
                </p>
                <ul className="space-y-2.5 text-xs text-[var(--ink-primary)]">
                  {[
                    midConfig.highlight,
                    "Auditoria anti-erro em todas as questões geradas",
                    "Correção de dissertativas com feedback ao aluno",
                    "Exportação editável em Word (.docx)",
                    "Textos prontos para colar no SIAP / diário",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>

              {/* Card 3: Multi-Turmas */}
              <article className="flex flex-col rounded-2xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-6">
                <div className="mb-3 flex h-9 items-center justify-between">
                  <Layers className="h-6 w-6 text-[var(--ink-primary)]" strokeWidth={1.4} />
                </div>
                <h2 className="text-xl font-semibold">Multi-Turmas</h2>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Maior volume, menor preço por crédito
                </p>

                <div className="mt-4 flex min-h-[48px] items-baseline gap-2">
                  <span className="font-mono-num text-2xl font-semibold">
                    A partir de R$ 99
                  </span>
                  <span className="text-[11px] leading-tight text-[var(--ink-secondary)]">
                    400 créditos (R$ 0,25/créd.)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSimulatedBalance((prev) => prev + 400);
                    setStatusMessage("Pix simulado: +400 créditos (Multi-Turmas).");
                  }}
                  className="mt-3 h-10 w-full rounded-xl bg-[var(--ink-primary)] text-sm font-medium text-white hover:opacity-90"
                >
                  Adquirir 400 créditos
                </button>
                <p className="mt-2 text-center text-[11px] text-[var(--ink-muted)]">
                  Sem mensalidade · Acumula por 12 meses
                </p>

                <hr className="my-4 border-[var(--hairline)]" />
                <p className="mb-2 text-xs text-[var(--ink-secondary)]">
                  Tudo do Semestre, mais:
                </p>
                <ul className="space-y-2.5 text-xs text-[var(--ink-primary)]">
                  {[
                    "Cobre 8 a 10 turmas completas ao longo do ano",
                    "Até 35% de economia comparado à recarga Express",
                    "Cabeçalho institucional no Word (.docx) e PDF",
                    "Indicado para professor horista e multi-escolas",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>

            <div className="text-center space-y-2 pt-1">
              <button
                type="button"
                onClick={() => setShowBusiness(true)}
                className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 underline underline-offset-4 hover:opacity-80"
              >
                <span>Ver Plano Business para Escolas e Redes</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <p className="mx-auto max-w-xl text-[11px] leading-relaxed text-[var(--ink-muted)]">
                Provas objetivas online, edição manual e PDF A4 nunca gastam créditos.
                Créditos têm validade de 12 meses e só são debitados após a geração ser validada sem erro.
              </p>
            </div>
          </>
        ) : (
          <section className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-surface)] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-[var(--accent)]" />
                <h2 className="font-editorial text-2xl font-normal">
                  Plano Business — Escolas e Redes
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowBusiness(false)}
                className="rounded-lg border border-[var(--hairline-strong)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-raised)]"
              >
                ← Voltar aos planos individuais
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs text-[var(--ink-muted)]">
                  Professores
                </label>
                <select
                  value={bizTeachers}
                  onChange={(e) => setBizTeachers(e.target.value)}
                  className="ps-input mt-1 text-sm"
                >
                  <option value="12">Até 15 professores</option>
                  <option value="35">16 a 50 professores</option>
                  <option value="100">51 a 150 professores</option>
                  <option value="250">Mais de 150</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--ink-muted)]">
                  Alunos ativos
                </label>
                <select
                  value={bizStudents}
                  onChange={(e) => setBizStudents(e.target.value)}
                  className="ps-input mt-1 text-sm"
                >
                  <option value="250">Até 300 alunos</option>
                  <option value="700">300 a 1.000 alunos</option>
                  <option value="2500">1.000 a 5.000 alunos</option>
                  <option value="6000">Acima de 5.000</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--ink-muted)]">
                  Uso principal
                </label>
                <select
                  value={bizUsage}
                  onChange={(e) =>
                    setBizUsage(e.target.value as "leve" | "medio" | "intenso")
                  }
                  className="ps-input mt-1 text-sm"
                >
                  <option value="leve">Aulas + SIAP</option>
                  <option value="medio">Aulas + Provas</option>
                  <option value="intenso">Completo + Correção IA</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--accent-soft)] px-4 py-3 text-xs">
              <span>
                Porte estimado: <strong>{bizTier.label}</strong> · Sugestão:{" "}
                <strong className="font-mono-num">
                  {suggestedPool.toLocaleString("pt-BR")} créditos/semestre
                </strong>{" "}
                ({bizTier.ref})
              </span>
              <button
                type="button"
                onClick={() =>
                  setStatusMessage(
                    `Solicitação Business simulada para ${bizTier.label} (${suggestedPool.toLocaleString("pt-BR")} créditos/semestre).`
                  )
                }
                className="rounded-lg bg-[var(--ink-primary)] px-4 py-2 font-medium text-white"
              >
                Solicitar proposta →
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
