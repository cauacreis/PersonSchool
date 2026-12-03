"use client";

import { useState } from "react";
import { Check, Sparkles, Building2, Coins, ShieldCheck } from "lucide-react";

interface CreditPack {
  id: string;
  name: string;
  description: string;
  priceBrl: number;
  credits: number;
  featured?: boolean;
  highlights: string[];
}

const CREDIT_PACKS: CreditPack[] = [
  {
    id: "express",
    name: "Recarga Express",
    description: "Para resolver uma semana corrida ou montar uma prova amanhã.",
    priceBrl: 19,
    credits: 50,
    highlights: [
      "Até 25 aulas avulsas rápidas com exercícios",
      "Ou ~10 aulas rápidas + 4 provas/diagnósticos",
      "Exportação Word (.docx) e PDF A4",
      "Auditoria anti-erro inclusa em todas as questões",
    ],
  },
  {
    id: "semestre",
    name: "Pacote Semestre",
    description: "Ideal para conduzir de 2 a 4 turmas o semestre inteiro.",
    priceBrl: 49,
    credits: 160,
    featured: true,
    highlights: [
      "Planos completos do semestre (roadmap + aulas detalhadas)",
      "Diagnósticos em 2 etapas anti-cola + Mapa de Lacunas",
      "Centenas de correções dissertativas com feedback",
      "Textos prontos para colar no SIAP / diário de classe",
    ],
  },
  {
    id: "anual",
    name: "Pacote Multi-Turmas",
    description: "Para professor horista, várias escolas ou o ano letivo todo.",
    priceBrl: 99,
    credits: 400,
    highlights: [
      "Cobre 8 a 10 turmas completas ao longo do ano",
      "Provas, listas, revisões e refações por IA",
      "Créditos cumulativos com validade de 12 meses",
      "Cabeçalho institucional personalizado no Word e PDF",
    ],
  },
];

/**
 * Rascunho de componente React para a futura rota `/planos`.
 * Mantido isolado em `rascunho/frontend/planos/` até aprovação final.
 */
export function PlanosDraftPreview() {
  const [simulatedBalance, setSimulatedBalance] = useState(15);
  const [selectedPack, setSelectedPack] = useState<CreditPack | null>(null);
  const [bizTeachers, setBizTeachers] = useState("10");
  const [bizStudents, setBizStudents] = useState("250");
  const [bizUsage, setBizUsage] = useState<"leve" | "medio" | "intenso">(
    "medio"
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const teacherCount = Number(bizTeachers);
  const studentCount = Number(bizStudents);
  const multiplier = bizUsage === "intenso" ? 1.4 : bizUsage === "leve" ? 0.75 : 1;

  const estimatedTier =
    teacherCount > 150 || studentCount > 4000
      ? { label: "Rede / Secretaria de Ensino", pool: 20000, hint: "R$ 1.800+/mês" }
      : teacherCount > 15 || studentCount > 350
        ? { label: "Escola Média", pool: 5000, hint: "R$ 650–850/mês" }
        : { label: "Escola Pequena / Cursinho", pool: 1500, hint: "R$ 299–390/mês" };

  const suggestedPool = Math.round((estimatedTier.pool * multiplier) / 100) * 100;

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--ink-primary)] pb-16">
      <div className="bg-[var(--ink-primary)] px-4 py-2 text-center text-xs text-[var(--bg-page)]">
        Rascunho de frontend em <code className="font-mono-num">rascunho/frontend/planos/</code> · Saldo simulado:{" "}
        <strong className="font-mono-num">{simulatedBalance} créditos</strong>
      </div>

      <div className="mx-auto max-w-6xl px-4 pt-10 space-y-12">
        <header className="text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
            <Coins className="h-3.5 w-3.5" strokeWidth={1.5} />
            Sem mensalidade · Pague só pelo que usar
          </span>
          <h1 className="font-editorial mx-auto max-w-3xl text-3xl sm:text-4xl font-normal">
            Créditos flexíveis para professores — e banco institucional para escolas
          </h1>
          <p className="mx-auto max-w-2xl text-sm sm:text-base text-[var(--ink-secondary)]">
            Edição manual, provas objetivas online e PDF A4 são sempre grátis. Use créditos apenas para gerar conteúdos e correções com IA.
          </p>
        </header>

        {statusMessage ? (
          <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3 text-sm text-[var(--ink-primary)]">
            {statusMessage}
          </div>
        ) : null}

        {/* Pacotes Modelo 1 */}
        <section className="grid gap-5 md:grid-cols-3">
          {CREDIT_PACKS.map((pack) => (
            <div
              key={pack.id}
              className={`relative flex flex-col justify-between rounded-2xl p-6 ${
                pack.featured
                  ? "border-2 border-[var(--accent)] bg-[var(--bg-surface)] shadow-sm"
                  : "border border-[var(--hairline)] bg-[var(--bg-card)]"
              }`}
            >
              {pack.featured ? (
                <span className="absolute -top-3 right-5 rounded-full bg-[var(--accent)] px-3 py-0.5 text-[11px] font-medium text-white">
                  Mais escolhido
                </span>
              ) : null}

              <div>
                <h2 className="text-lg font-medium">{pack.name}</h2>
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  {pack.description}
                </p>

                <div className="mt-4 flex items-baseline gap-2">
                  <span className="font-mono-num text-3xl font-semibold">
                    R$ {pack.priceBrl}
                  </span>
                  <span className="text-xs text-[var(--ink-muted)]">
                    pagamento único
                  </span>
                </div>

                <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-raised)] px-2.5 py-1 font-mono-num text-xs font-medium">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>
                    {pack.credits} créditos · R${" "}
                    {(pack.priceBrl / pack.credits).toFixed(2).replace(".", ",")}
                    /créd.
                  </span>
                </div>

                <ul className="mt-5 space-y-2 text-xs text-[var(--ink-secondary)]">
                  {pack.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--mastery-proficient)]"
                        strokeWidth={2}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedPack(pack);
                  setSimulatedBalance((prev) => prev + pack.credits);
                  setStatusMessage(
                    `Simulação: "${pack.name}" selecionado (+${pack.credits} créditos somados ao saldo de teste).`
                  );
                }}
                className={`mt-6 inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-medium ${
                  pack.featured
                    ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                    : "border border-[var(--hairline-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                }`}
              >
                {selectedPack?.id === pack.id
                  ? "Selecionado na simulação ✓"
                  : "Recarregar com Pix →"}
              </button>
            </div>
          ))}
        </section>

        {/* Plano Business */}
        <section className="rounded-2xl border border-[var(--hairline-strong)] border-l-4 border-l-[var(--accent)] bg-[var(--bg-surface)] p-6 sm:p-8 grid gap-8 lg:grid-cols-2">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
              <Building2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              Plano Business · Sob Consulta
            </span>
            <h2 className="font-editorial text-2xl sm:text-3xl font-normal">
              Banco de créditos compartilhado para sua escola ou rede
            </h2>
            <p className="text-sm text-[var(--ink-secondary)]">
              Orçamento calibrado por quantidade de professores, porte de alunos e intensidade de uso, com faturamento PJ e NF.
            </p>
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-4 text-xs text-[var(--ink-secondary)] space-y-1.5">
              <p className="flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
                Estimativa automática de porte (simulação)
              </p>
              <p>
                Perfil: <strong>{estimatedTier.label}</strong> · Pool sugerido:{" "}
                <strong className="font-mono-num">
                  {suggestedPool.toLocaleString("pt-BR")} créditos/semestre
                </strong>{" "}
                · Faixa indicativa: <strong>{estimatedTier.hint}</strong>
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                Professores utilizadores
              </label>
              <select
                value={bizTeachers}
                onChange={(e) => setBizTeachers(e.target.value)}
                className="ps-input mt-1 text-sm"
              >
                <option value="10">Até 15 professores</option>
                <option value="35">16 a 50 professores</option>
                <option value="120">51 a 150 professores</option>
                <option value="300">Mais de 150 professores</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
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
                <option value="6000">Acima de 5.000 alunos</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                Intensidade de uso
              </label>
              <select
                value={bizUsage}
                onChange={(e) =>
                  setBizUsage(e.target.value as "leve" | "medio" | "intenso")
                }
                className="ps-input mt-1 text-sm"
              >
                <option value="leve">Planejamento + Aulas rápidas + SIAP</option>
                <option value="medio">Planejamento + Provas + Diagnósticos</option>
                <option value="intenso">Ciclo completo + Correção IA em escala</option>
              </select>
            </div>
            <div className="sm:col-span-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  setStatusMessage(
                    `Proposta simulada registrada para ${estimatedTier.label} (${suggestedPool.toLocaleString("pt-BR")} créditos/semestre).`
                  )
                }
                className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Simular solicitação de proposta Business →
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
