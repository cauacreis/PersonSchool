import Link from "next/link";
import { ArrowRight, Check, Clock } from "lucide-react";
import { BrandMark } from "@/components/layout/app-header";
import { StudentCodeEntry } from "@/components/landing/student-code-entry";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

const WORKFLOW_STEPS = [
  {
    number: "01",
    title: "Você traz a ementa. A turma mostra o nível real",
    description:
      "Suba um PDF, DOCX ou cole os conteúdos. O sistema gera um diagnóstico online com link e QR Code para os alunos responderem no celular sem cadastro.",
  },
  {
    number: "02",
    title: "Correção automática com a sua palavra final",
    description:
      "Questões objetivas e dissertativas são corrigidas com critérios claros e viram um painel simples dos tópicos que precisam de reforço. Discordou de alguma nota? Você ajusta em um clique.",
  },
  {
    number: "03",
    title: "Semestre, aulas e provas prontos para usar ou imprimir",
    description:
      "O plano de aulas reforça onde a turma travou e acelera o que ela já domina. Cada aula traz sugestões práticas, texto para o quadro, roteiro de slides, registro para o SIAP e versão A4 com gabarito.",
  },
] as const;

const FAQ_ITEMS = [
  {
    question: "O conteúdo não vai sair genérico igual chat de IA?",
    answer:
      "Não, porque o sistema não chuta o nível da sua turma. Primeiro ele mede onde os alunos realmente erram no diagnóstico, e só depois distribui a carga horária e os exemplos das aulas.",
  },
  {
    question: "Meus alunos precisam criar conta ou baixar aplicativo?",
    answer:
      "Não. Eles abrem o link ou leem o QR Code no navegador do celular, colocam o nome e respondem. As respostas ficam salvas automaticamente.",
  },
  {
    question: "Eu perco o controle do meu planejamento?",
    answer:
      "Nunca. Tudo é editável manualmente, incluindo títulos, aulas, questões, gabarito e notas. Se preferir, peça um ajuste específico em português sem perder o resto do semestre.",
  },
  {
    question: "Minha escola usa prova no papel. Serve para mim?",
    answer:
      "Sim. Qualquer avaliação ou plano de aula pode ser impresso em A4 com um clique, separando a folha do aluno e a folha do professor com gabarito.",
  },
] as const;

export default async function HomePage() {
  const auth = await getAuthenticatedTeacher();
  const isLoggedIn = Boolean(auth.user);

  const primaryHref = isLoggedIn ? "/dashboard" : "/cadastro";
  const primaryLabel = isLoggedIn
    ? "Ir para minhas turmas"
    : "Montar minha primeira turma";

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <header className="border-b border-[var(--hairline)] bg-[var(--bg-card)]">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
          <Link href="/" className="shrink-0">
            <BrandMark />
          </Link>
          <nav
            aria-label="Navegação principal"
            className="flex items-center gap-2.5 sm:gap-6"
          >
            <a
              href="#acesso-aluno"
              className="whitespace-nowrap text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)] sm:text-sm"
            >
              Sou aluno
            </a>
            <Link
              href={isLoggedIn ? "/dashboard" : "/login"}
              className="whitespace-nowrap text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] sm:text-sm"
            >
              {isLoggedIn ? "Abrir painel" : "Entrar"}
            </Link>
            <Link
              href={isLoggedIn ? "/turmas/nova" : "/cadastro"}
              className="inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] sm:px-4 sm:text-sm"
            >
              {isLoggedIn ? (
                <span>Nova turma</span>
              ) : (
                <>
                  <span className="sm:hidden">Começar</span>
                  <span className="hidden sm:inline">Montar turma</span>
                </>
              )}
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-6 py-12 lg:py-20">
        {/* 1. Hero assimétrico */}
        <section className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <h1 className="font-editorial text-4xl leading-[1.06] font-normal tracking-tight text-[var(--ink-primary)] sm:text-5xl">
              Pare de gastar o domingo planejando aula e corrigindo prova
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
              Envie sua ementa e aplique um diagnóstico rápido na turma. O PersonSchool corrige as respostas, mostra onde cada aluno travou e monta o semestre inteiro em aulas, tarefas e provas prontas para editar ou imprimir.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
              <Link
                href={primaryHref}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] sm:w-auto"
              >
                <span>{primaryLabel}</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </Link>
              {!isLoggedIn ? (
                <Link
                  href="/login"
                  className="inline-flex h-12 items-center justify-center px-2 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                >
                  Já tenho conta
                </Link>
              ) : null}
            </div>

            <p className="mt-4 text-xs text-[var(--ink-muted)]">
              Grátis para começar · Alunos respondem sem criar conta · Tudo editável
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-6 shadow-[0_8px_24px_rgba(31,27,22,0.06)]">
              <div className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] pb-4">
                <div>
                  <p className="text-xs font-medium text-[var(--ink-muted)]">
                    Dificuldades da Turma · Exemplo
                  </p>
                  <p className="mt-0.5 text-base font-medium text-[var(--ink-primary)]">
                    Matemática · Funções e Modelagem (24 alunos)
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-[var(--accent-soft)] px-2.5 py-1 font-mono-num text-xs font-medium text-[var(--accent)]">
                  Média 61%
                </span>
              </div>

              <div className="mt-5 space-y-3">
                <div
                  className="mastery-margin rounded-[10px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-3.5"
                  data-band="critical"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--ink-primary)]">
                      Operações com frações e sinais (Pré-requisito)
                    </span>
                    <span className="font-mono-num text-sm font-medium text-[var(--mastery-critical)]">
                      34%
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                    <div className="h-full w-[34%] bg-[var(--mastery-critical)]" />
                  </div>
                  <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                    Equívoco recorrente: soma denominadores diretamente em 14 respostas escritas.
                  </p>
                </div>

                <div
                  className="mastery-margin rounded-[10px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-3.5"
                  data-band="developing"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--ink-primary)]">
                      Equações lineares de 1º grau
                    </span>
                    <span className="font-mono-num text-sm font-medium text-[#8A5912]">
                      62%
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                    <div className="h-full w-[62%] bg-[var(--mastery-developing)]" />
                  </div>
                </div>

                <div
                  className="mastery-margin rounded-[10px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-3.5"
                  data-band="proficient"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--ink-primary)]">
                      Leitura básica de plano cartesiano
                    </span>
                    <span className="font-mono-num text-sm font-medium text-[var(--mastery-proficient)]">
                      86%
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                    <div className="h-full w-[86%] bg-[var(--mastery-proficient)]" />
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-[10px] border border-[var(--hairline)] bg-[var(--bg-raised)] p-4">
                <p className="text-xs font-medium text-[var(--ink-muted)]">
                  Ajuste automático aplicado ao roadmap
                </p>
                <div className="mt-2 space-y-2 text-sm text-[var(--ink-primary)]">
                  <div className="flex items-center justify-between gap-3">
                    <span>Aula 1 · Nivelamento em frações e regras de sinal</span>
                    <span className="shrink-0 font-mono-num text-xs text-[var(--mastery-critical)]">
                      Ênfase alta
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Aula 2 · Transição para equações e modelagem</span>
                    <span className="shrink-0 font-mono-num text-xs text-[var(--ink-secondary)]">
                      Padrão
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Aula 3 · Plano cartesiano aplicado (enxuta)</span>
                    <span className="shrink-0 font-mono-num text-xs text-[var(--mastery-proficient)]">
                      Enxuta
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--hairline)] pt-3 font-mono-num text-xs text-[var(--ink-muted)]">
                <span>16 aulas no roadmap</span>
                <span>5 blocos por aula</span>
                <span>PDF A4 com gabarito</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. O Segundo Turno Invisível */}
        <section className="mt-20 border-t border-[var(--hairline)] pt-16">
          <div className="grid items-start gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="font-editorial text-3xl leading-[1.15] font-normal tracking-tight text-[var(--ink-primary)] sm:text-4xl">
                O trabalho do professor raramente acaba quando bate o sinal
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[var(--ink-secondary)]">
                Entre uma turma e outra, sobra a pilha de provas abertas para corrigir, o plano da semana para montar do zero e a frustração de descobrir no meio do bimestre que metade da sala não dominava a base.
              </p>
              <p className="mt-4 text-base leading-relaxed text-[var(--ink-secondary)]">
                O PersonSchool assume a parte repetitiva de diagnosticar, estruturar e montar listas para que o tempo fora da escola volte a ser seu: jantar sem prova aberta na mesa, fechar o notebook no fim de semana, ficar com a família ou ter cabeça para estudar o que você gosta.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
              <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-raised)]/65 p-6">
                <p className="text-sm font-medium text-[var(--ink-secondary)]">
                  Na mão hoje
                </p>
                <ul className="mt-4 space-y-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  <li className="flex items-start gap-2.5">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" strokeWidth={1.5} />
                    <span>Monta o plano no escuro sem saber o que a turma já esqueceu</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" strokeWidth={1.5} />
                    <span>Passa a noite corrigindo resposta dissertativa uma por uma</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" strokeWidth={1.5} />
                    <span>Refaz lista, prova e revisão toda semana no editor de texto</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--bg-card)] p-6">
                <p className="text-sm font-medium text-[var(--accent)]">
                  Com o PersonSchool
                </p>
                <ul className="mt-4 space-y-3 text-sm leading-relaxed text-[var(--ink-primary)]">
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
                    <span>Diagnostica a base da turma antes via link ou QR Code</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
                    <span>Corrige objetivas e dissertativas por rubrica com revisão em 1 clique</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
                    <span>Entrega o semestre, aulas em 5 blocos e provas A4 prontos para editar</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Mecanismo Único em 3 passos */}
        <section className="mt-20 border-t border-[var(--hairline)] pt-16">
          <h2 className="max-w-2xl font-editorial text-3xl leading-[1.15] font-normal tracking-tight text-[var(--ink-primary)] sm:text-4xl">
            Mais rápido que fazer na mão, mais preciso que plano pronto da internet
          </h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {WORKFLOW_STEPS.map((step) => (
              <div
                key={step.number}
                className="border-t border-[var(--hairline-strong)] pt-6"
              >
                <span className="font-mono-num text-xs font-medium text-[var(--accent)]">
                  {step.number}
                </span>
                <h3 className="mt-2 text-base font-medium text-[var(--ink-primary)]">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. FAQ Direto */}
        <section
          aria-labelledby="faq-heading"
          className="mt-20 border-t border-[var(--hairline)] pt-16"
        >
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2
                id="faq-heading"
                className="font-editorial text-3xl leading-[1.15] font-normal tracking-tight text-[var(--ink-primary)] sm:text-4xl"
              >
                Perguntas diretas antes de testar
              </h2>
            </div>
            <div className="divide-y divide-[var(--hairline)] border-y border-[var(--hairline)] lg:col-span-8">
              {FAQ_ITEMS.map((item) => (
                <details key={item.question} className="ps-faq-item py-5">
                  <summary className="text-base font-medium text-[var(--ink-primary)]">
                    <span>{item.question}</span>
                  </summary>
                  <p className="mt-3 pl-7 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Fechamento + Acesso do Aluno */}
        <section className="mt-20">
          <div className="flex flex-col justify-between gap-6 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-8 sm:flex-row sm:items-center sm:p-10">
            <div className="max-w-xl">
              <h2 className="font-editorial text-2xl leading-[1.2] font-normal tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                Teste com uma turma hoje e veja o semestre montado em minutos
              </h2>
              <p className="mt-2 text-sm text-[var(--ink-muted)]">
                Sem cartão · Tudo editável · Impressão em A4
              </p>
            </div>
            <Link
              href={primaryHref}
              className="inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-6 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] sm:w-auto"
            >
              <span>{primaryLabel}</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </Link>
          </div>

          <div
            id="acesso-aluno"
            className="mt-8 scroll-mt-20 rounded-2xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-6"
          >
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div>
                <p className="text-sm font-medium text-[var(--ink-primary)]">
                  Recebeu um código do seu professor?
                </p>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  Não precisa criar conta. Digite o código para responder no celular ou computador.
                </p>
              </div>
              <StudentCodeEntry compact />
            </div>
          </div>
        </section>
      </main>

      <footer className="mt-16 border-t border-[var(--hairline)] bg-[var(--bg-card)]">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center">
          <p className="text-xs text-[var(--ink-muted)]">
            PersonSchool · Diagnóstico de turma e planejamento adaptativo
          </p>
          <div className="flex items-center gap-6 text-xs font-medium text-[var(--ink-secondary)]">
            <Link href="/login" className="transition-colors hover:text-[var(--ink-primary)]">
              Entrar
            </Link>
            <Link href="/cadastro" className="transition-colors hover:text-[var(--ink-primary)]">
              Criar conta
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
