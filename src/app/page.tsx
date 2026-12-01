import Link from "next/link";
import { ArrowRight, CheckCircle2, ClipboardCheck, Layers, SlidersHorizontal } from "lucide-react";
import { BrandMark } from "@/components/layout/app-header";
import { StudentCodeEntry } from "@/components/landing/student-code-entry";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export default async function HomePage() {
  const auth = await getAuthenticatedTeacher();
  const isLoggedIn = Boolean(auth.user);

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <header className="border-b border-[var(--hairline)] bg-[var(--bg-card)]">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-6">
          <Link href="/">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href={isLoggedIn ? "/dashboard" : "/login"}
              className="text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
            >
              {isLoggedIn ? "Abrir painel" : "Entrar"}
            </Link>
            <Link
              href={isLoggedIn ? "/turmas/nova" : "/cadastro"}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              <span>{isLoggedIn ? "Nova turma" : "Criar conta"}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-6 py-12 lg:py-20">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <h1 className="font-editorial text-4xl leading-[1.08] font-normal tracking-tight text-[var(--ink-primary)] sm:text-5xl">
              Diagnostique a turma antes de planejar o semestre
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
              Informe sua ementa ou tema de aula. O PersonSchool gera o questionário diagnóstico online, identifica exatamente onde cada aluno trava e organiza o roadmap do semestre, planos de aula, tarefas, provas e revisões editáveis.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={isLoggedIn ? "/dashboard" : "/cadastro"}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
              >
                <span>{isLoggedIn ? "Ir para minhas turmas" : "Começar como professor"}</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 items-center rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-5 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-raised)]"
              >
                Acessar conta
              </Link>
            </div>

            <div className="mt-8 border-t border-[var(--hairline)] pt-6">
              <p className="text-sm font-medium text-[var(--ink-primary)]">
                É aluno e recebeu um código da sala?
              </p>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Não precisa criar conta. Digite o código abaixo para responder no celular ou computador.
              </p>
              <StudentCodeEntry />
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-6 shadow-[0_8px_24px_rgba(31,27,22,0.06)]">
              <div className="flex items-center justify-between border-b border-[var(--hairline)] pb-4">
                <div>
                  <p className="text-xs font-medium text-[var(--ink-muted)]">
                    Mapa de Lacunas — Exemplo de Fluxo
                  </p>
                  <p className="mt-0.5 text-base font-medium text-[var(--ink-primary)]">
                    Matemática · Funções e Modelagem (24 alunos)
                  </p>
                </div>
                <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-1 font-mono-num text-xs font-medium text-[var(--accent)]">
                  Média 61%
                </span>
              </div>

              <div className="mt-5 space-y-3">
                <div className="mastery-margin rounded-lg border border-[var(--hairline)] bg-[var(--bg-surface)] p-3.5" data-band="critical">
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

                <div className="mastery-margin rounded-lg border border-[var(--hairline)] bg-[var(--bg-surface)] p-3.5" data-band="developing">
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

                <div className="mastery-margin rounded-lg border border-[var(--hairline)] bg-[var(--bg-surface)] p-3.5" data-band="proficient">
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

              <div className="mt-5 rounded-xl border border-[var(--hairline)] bg-[var(--bg-raised)] p-4">
                <p className="text-xs font-medium text-[var(--ink-muted)]">
                  Ajuste automático aplicado ao roadmap
                </p>
                <div className="mt-2 space-y-2 text-sm text-[var(--ink-primary)]">
                  <div className="flex items-center justify-between">
                    <span>Aula 1 · Nivelamento em frações e regras de sinal</span>
                    <span className="font-mono-num text-xs text-[var(--mastery-critical)]">Ênfase alta</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Aula 2 · Transição para equações e modelagem</span>
                    <span className="font-mono-num text-xs text-[var(--ink-secondary)]">Padrão</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Aula 3 · Plano cartesiano aplicado (enxuta)</span>
                    <span className="font-mono-num text-xs text-[var(--mastery-proficient)]">Enxuta</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section className="mt-20 border-t border-[var(--hairline)] pt-12">
          <div className="grid gap-6 md:grid-cols-4">
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
              <ClipboardCheck className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.5} />
              <h2 className="mt-3 text-base font-medium text-[var(--ink-primary)]">
                Diagnóstico sem fricção
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Questões objetivas e dissertativas geradas a partir da ementa, respondidas pelos alunos via link ou QR Code.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
              <Layers className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.5} />
              <h2 className="mt-3 text-base font-medium text-[var(--ink-primary)]">
                Roadmap em 2 etapas
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Primeiro distribui o semestre com base nos erros reais. Depois detalha cada aula em 5 blocos estruturados.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
              <SlidersHorizontal className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.5} />
              <h2 className="mt-3 text-base font-medium text-[var(--ink-primary)]">
                Controle total do professor
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Edite notas, questões, aulas ou peça ajustes à IA em português sem perder o restante do planejamento.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
              <CheckCircle2 className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.5} />
              <h2 className="mt-3 text-base font-medium text-[var(--ink-primary)]">
                Online ou impresso em A4
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Aplique tarefas e provas online alimentando o mapa de domínio ou imprima versões Aluno e Professor com gabarito.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
