"use client";

import { useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  Coins,
  Layers,
  School,
  Sparkles,
} from "lucide-react";

/**
 * Rascunho compacto (abas Para professores | Escolas e Redes) da futura rota `/planos`.
 * Mantido isolado em `rascunho/frontend/planos/` até aprovação final.
 */
export function PlanosDraftPreview() {
  const [audience, setAudience] = useState<"individual" | "business">(
    "individual"
  );
  const [midTier, setMidTier] = useState<"express" | "semestre">("semestre");
  const [simulatedBalance, setSimulatedBalance] = useState(15);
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
          subtitle: "Para 2 a 4 turmas sem mensalidade",
          price: 49,
          credits: 160,
          perCredit: "0,31",
          highlight: "160 créditos (~80 aulas rápidas ou semestre completo)",
        };

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--ink-primary)] py-8 px-4">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-editorial text-3xl font-normal">
            Planos que acompanham seu semestre
          </h1>
          <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 font-mono-num text-xs font-medium text-[var(--accent)]">
            Saldo simulado: {simulatedBalance} créditos
          </span>
        </div>

        <div className="flex justify-center">
          <div className="inline-flex rounded-xl border border-[var(--hairline)] bg-[var(--bg-raised)] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setAudience("individual")}
              className={`rounded-lg px-4 py-1.5 ${
                audience === "individual"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              Para professores
            </button>
            <button
              type="button"
              onClick={() => setAudience("business")}
              className={`rounded-lg px-4 py-1.5 ${
                audience === "business"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-secondary)]"
              }`}
            >
              Escolas e Redes
            </button>
          </div>
        </div>

        {statusMessage ? (
          <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-2.5 text-xs text-[var(--ink-primary)]">
            {statusMessage}
          </div>
        ) : null}

        {audience === "individual" ? (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              {/* Card 1: Grátis */}
              <article className="flex flex-col rounded-2xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-6">
                <div className="mb-3 flex h-9 items-center">
                  <Coins className="h-6 w-6" strokeWidth={1.4} />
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
                  className="mt-3 h-10 w-full rounded-xl border border-[var(--hairline)] bg-[var(--bg-raised)] text-sm font-medium"
                >
                  Começar gratuitamente
                </button>
                <p className="mt-2 min-h-[16px]" />
                <hr className="my-4 border-[var(--hairline)]" />
                <ul className="space-y-2 text-xs">
                  {[
                    "15 créditos iniciais para testar aulas e provas com IA",
                    "Criar turmas e editar questões na mão com Ctrl+Z",
                    "Provas objetivas online grátis (alunos ilimitados)",
                    "Mapa de Lacunas automático da turma",
                    "Impressão em PDF A4 e duplicação de turmas",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>

              {/* Card 2: Créditos */}
              <article className="flex flex-col rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-surface)] p-6 shadow-sm">
                <div className="mb-3 flex h-9 items-center justify-between gap-2">
                  <Sparkles className="h-6 w-6" strokeWidth={1.4} />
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
                      Semestre <span className="font-semibold text-[var(--accent)]">· -19%</span>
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
                  className="mt-3 h-10 w-full rounded-xl bg-[var(--accent)] text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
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
                <ul className="space-y-2 text-xs">
                  {[
                    midConfig.highlight,
                    "Auditoria anti-erro em todas as questões geradas",
                    "Correção de dissertativas com feedback individual",
                    "Exportação editável em Word (.docx)",
                    "Textos prontos para colar no SIAP / diário de classe",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>

              {/* Card 3: Multi-Turmas */}
              <article className="flex flex-col rounded-2xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-6">
                <div className="mb-3 flex h-9 items-center">
                  <Layers className="h-6 w-6" strokeWidth={1.4} />
                </div>
                <h2 className="text-xl font-semibold">Multi-Turmas</h2>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Maior volume, menor preço por crédito
                </p>
                <div className="mt-4 flex min-h-[48px] items-baseline gap-2">
                  <span className="font-mono-num text-2xl font-semibold">
                    A partir de R$ 99
                  </span>
                  <span className="text-[11px] text-[var(--ink-secondary)]">
                    400 créditos (R$ 0,25/créd.)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSimulatedBalance((prev) => prev + 400);
                    setStatusMessage("Pix simulado: +400 créditos (Multi-Turmas).");
                  }}
                  className="mt-3 h-10 w-full rounded-xl bg-[var(--ink-primary)] text-sm font-medium text-white"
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
                <ul className="space-y-2 text-xs">
                  {[
                    "Cobre 8 a 10 turmas completas ao longo do ano",
                    "Até 35% de economia comparado à recarga Express",
                    "Cabeçalho institucional no Word (.docx) e PDF",
                    "Indicado para professor horista e multi-escolas",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setAudience("business")}
                className="inline-flex items-center gap-1 text-sm font-medium text-[var(--accent)] underline underline-offset-4"
              >
                <span>Ver planos para Escolas e Redes (Business)</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </>
        ) : (
          <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2">
            {/* Business 1: Escola & Cursinho */}
            <article className="flex flex-col rounded-2xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-6">
              <div className="mb-3 flex items-center justify-between">
                <School className="h-6 w-6" strokeWidth={1.4} />
                <span className="rounded-full bg-[var(--bg-raised)] px-2.5 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                  2–50 professores
                </span>
              </div>
              <h2 className="text-xl font-semibold">Escola &amp; Cursinho</h2>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Banco semestral compartilhado e previsível
              </p>

              <div className="mt-4 rounded-xl border border-[var(--hairline)] bg-[var(--bg-page)] p-3.5 space-y-3 text-xs">
                <div>
                  <div className="flex items-baseline justify-between font-semibold">
                    <span>Escola Pequena</span>
                    <span className="font-mono-num text-base">
                      R$ 1.490 <span className="text-[11px] font-normal">/sem</span>
                    </span>
                  </div>
                  <p className="text-[var(--ink-secondary)]">
                    Até 15 professores · 1.500 créditos compartilhados
                  </p>
                </div>
                <div className="border-t border-[var(--hairline)] pt-2.5">
                  <div className="flex items-baseline justify-between font-semibold">
                    <span>Escola Média</span>
                    <span className="font-mono-num text-base">
                      R$ 3.900 <span className="text-[11px] font-normal">/sem</span>
                    </span>
                  </div>
                  <p className="text-[var(--ink-secondary)]">
                    Até 50 professores · 5.000 créditos + treinamento 1h
                  </p>
                </div>
              </div>

              <ul className="mt-4 flex-1 space-y-2 text-xs">
                {[
                  "Banco único de créditos dividido entre professores",
                  "Cabeçalho oficial único no Word (.docx) e PDF A4",
                  "Textos padronizados para SIAP e diário de classe",
                  "Provas em 2 etapas anti-cola + Mapa de Lacunas",
                  "Nota Fiscal, boleto faturado ou Pix PJ",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() =>
                  setStatusMessage("Simulação: formulário de proposta Escola & Cursinho acionado.")
                }
                className="mt-5 h-10 w-full rounded-xl bg-[var(--ink-primary)] text-sm font-medium text-white"
              >
                Solicitar pacote Escola →
              </button>
            </article>

            {/* Business 2: Redes & Secretarias */}
            <article className="flex flex-col rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-surface)] p-6 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <Building2 className="h-6 w-6" strokeWidth={1.4} />
                <span className="rounded-full bg-[var(--bg-raised)] px-2.5 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                  50+ professores
                </span>
              </div>
              <h2 className="text-xl font-semibold">Redes &amp; Secretarias</h2>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Uso flexível sob medida por alunos e volume
              </p>

              <div className="mt-4 rounded-xl border border-[var(--hairline)] bg-[var(--bg-page)] p-3.5 text-xs">
                <p className="font-semibold">Sob consulta · Preço em atacado</p>
                <p className="mt-1 text-[var(--ink-secondary)]">
                  Calculado conforme quantidade de utilizadores, alunos ativos e volume de uso. Contrato anual, boleto ou empenho público.
                </p>
              </div>

              <p className="mt-4 mb-2 text-xs text-[var(--ink-secondary)]">
                Tudo do Escola &amp; Cursinho, mais:
              </p>
              <ul className="flex-1 space-y-2 text-xs">
                {[
                  "Cotas mensais configuráveis por professor/unidade",
                  "Painel da coordenação por série e disciplina",
                  "Alinhamento BNCC e relatórios gerenciais",
                  "Piloto controlado de 15 dias com turma real",
                  "Recargas extras em atacado sob demanda",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() =>
                  setStatusMessage("Simulação: formulário Redes & Secretarias acionado.")
                }
                className="mt-5 h-10 w-full rounded-xl bg-[var(--accent)] text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Falar com consultor / Solicitar proposta →
              </button>
            </article>
          </div>
        )}
      </div>
    </div>
  );
}
