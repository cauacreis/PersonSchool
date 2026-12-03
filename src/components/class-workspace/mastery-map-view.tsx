"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Download } from "lucide-react";
import { MasteryBadge } from "@/components/ui/mastery-margin";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import {
  CATEGORY_LABELS,
  EMPHASIS_LABELS,
  formatPct,
} from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  ClassRecord,
  MasteryReport,
  StudentMasteryProfile,
  SubmissionAnswerRecord,
  SubmissionRecord,
} from "@/types/domain";

interface MasteryMapViewProps {
  classRecord: ClassRecord;
  mastery: MasteryReport;
  assessments: AssessmentRecord[];
  questions: AssessmentQuestionRecord[];
  submissions: SubmissionRecord[];
  answers: SubmissionAnswerRecord[];
}

export function MasteryMapView({
  classRecord,
  mastery,
  assessments,
  questions,
  submissions,
  answers,
}: MasteryMapViewProps) {
  const [sortMode, setSortMode] = useState<"priority" | "curriculum">("priority");
  const [selectedStudent, setSelectedStudent] =
    useState<StudentMasteryProfile | null>(null);

  const orderedTopics = useMemo(() => {
    const list = [...mastery.topicMasteries];
    if (sortMode === "priority") {
      return list.sort((a, b) => b.priorityScore - a.priorityScore);
    }
    return list;
  }, [mastery.topicMasteries, sortMode]);

  const assessmentMap = new Map(assessments.map((a) => [a.id, a]));
  const questionMap = new Map(questions.map((q) => [q.id, q]));

  const selectedStudentSubmissions = selectedStudent
    ? submissions.filter((s) => s.student_id === selectedStudent.studentId)
    : [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-editorial text-2xl font-normal text-[var(--ink-primary)]">
            Dificuldades da turma
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Consolidado em tempo real a partir de {mastery.submittedCount} entregas avaliadas em diagnósticos, tarefas e provas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/classes/${classRecord.id}/mastery?format=csv`}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
          >
            <Download className="h-4 w-4" strokeWidth={1.5} />
            <span>Exportar planilha (CSV)</span>
          </a>
          <Link
            href={`/turmas/${classRecord.id}/roadmap`}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <span>Montar plano de aulas com estes dados</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
          </Link>
        </div>
      </div>

      {/* Topic Mastery Matrix */}
      <section className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--hairline)] pb-4">
          <div>
            <h3 className="text-base font-medium text-[var(--ink-primary)]">
              Domínio por tópico e equívocos literais
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Pré-requisitos críticos recebem prioridade automática na recomendação de carga horária.
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Ordenação de tópicos"
            className="flex items-center gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sortMode === "priority"}
              onClick={() => setSortMode("priority")}
              className="ps-nav-tab px-2 pb-1.5 text-xs text-[var(--ink-secondary)]"
            >
              Maior urgência primeiro
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sortMode === "curriculum"}
              onClick={() => setSortMode("curriculum")}
              className="ps-nav-tab px-2 pb-1.5 text-xs text-[var(--ink-secondary)]"
            >
              Ordem da ementa
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {orderedTopics.map((topic) => {
            const totalMeasured =
              topic.criticalCount +
              topic.developingCount +
              topic.proficientCount;
            const criticalW =
              totalMeasured > 0
                ? (topic.criticalCount / totalMeasured) * 100
                : 0;
            const developingW =
              totalMeasured > 0
                ? (topic.developingCount / totalMeasured) * 100
                : 0;
            const proficientW =
              totalMeasured > 0
                ? (topic.proficientCount / totalMeasured) * 100
                : 0;

            return (
              <div
                key={topic.topicId}
                data-band={topic.band}
                className="mastery-margin rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                      <span>{CATEGORY_LABELS[topic.category]}</span>
                      {topic.bnccCode ? (
                        <span className="font-mono-num">
                          · {topic.bnccCode}
                        </span>
                      ) : null}
                      <span>
                        · {EMPHASIS_LABELS[topic.recommendedEmphasis]}
                      </span>
                    </div>
                    <h4 className="mt-1 text-base font-medium text-[var(--ink-primary)]">
                      {topic.title}
                    </h4>
                  </div>

                  <div className="flex items-center gap-3">
                    <MasteryBadge band={topic.band} scorePct={topic.averagePct} />
                  </div>
                </div>

                {/* Distribution bar */}
                <div className="mt-3">
                  {totalMeasured > 0 ? (
                    <>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-raised)]">
                        {criticalW > 0 ? (
                          <div
                            style={{ width: `${criticalW}%` }}
                            className="bg-[var(--mastery-critical)]"
                            title={`${topic.criticalCount} críticos`}
                          />
                        ) : null}
                        {developingW > 0 ? (
                          <div
                            style={{ width: `${developingW}%` }}
                            className="bg-[var(--mastery-developing)]"
                            title={`${topic.developingCount} em desenvolvimento`}
                          />
                        ) : null}
                        {proficientW > 0 ? (
                          <div
                            style={{ width: `${proficientW}%` }}
                            className="bg-[var(--mastery-proficient)]"
                            title={`${topic.proficientCount} consolidados`}
                          />
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-4 font-mono-num text-xs text-[var(--ink-muted)]">
                        <span>Crítico: {topic.criticalCount}</span>
                        <span>Desenvolvimento: {topic.developingCount}</span>
                        <span>Consolidado: {topic.proficientCount}</span>
                        <span>Amostra: {topic.sampleSize} alunos</span>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-[var(--ink-muted)]">
                      Ainda sem respostas corrigidas vinculadas a este tópico.
                    </p>
                  )}
                </div>

                {topic.topMisconceptions.length > 0 ? (
                  <div className="mt-3 rounded-lg border border-[var(--hairline)] bg-[var(--bg-card)] px-3 py-2.5">
                    <p className="text-xs font-medium text-[var(--ink-secondary)]">
                      Dificuldades recorrentes observadas nas respostas
                    </p>
                    <ul className="mt-1 space-y-1 text-xs text-[var(--ink-primary)]">
                      {topic.topMisconceptions.map((m) => (
                        <li key={m.text} className="flex justify-between gap-2">
                          <span>{m.text}</span>
                          <span className="font-mono-num text-[var(--ink-muted)]">
                            {m.count}x
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* Per-student breakdown table */}
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-medium text-[var(--ink-primary)]">
            Situação individual dos alunos ({mastery.studentProfiles.length})
          </h3>
          <p className="text-xs text-[var(--ink-muted)]">
            Clique em um aluno para inspecionar os tópicos de menor desempenho e suas respostas recentes.
          </p>
        </div>

        {mastery.studentProfiles.length === 0 ? (
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--ink-muted)]">
            Nenhum aluno registrou envio ainda.
          </div>
        ) : (
          <ResponsiveTable
            caption="Mapa individual de domínio dos alunos"
            columns={[
              "Aluno",
              "Desempenho",
              "Entregas",
              "Maior dificuldade",
              "Detalhe",
            ]}
          >
            {mastery.studentProfiles.map((st) => (
              <tr key={st.studentId}>
                <th scope="row">
                  <div>{st.displayName}</div>
                  {st.externalIdentifier ? (
                    <div className="text-xs font-normal text-[var(--ink-muted)]">
                      {st.externalIdentifier}
                    </div>
                  ) : null}
                </th>
                <td>
                  <MasteryBadge band={st.band} scorePct={st.overallPct} />
                </td>
                <td className="font-mono-num">{st.assessmentsCompleted}</td>
                <td className="text-xs text-[var(--ink-secondary)]">
                  {st.weakTopics.length > 0
                    ? st.weakTopics
                        .slice(0, 2)
                        .map((w) => `${w.title} (${Math.round(w.avgPct)}%)`)
                        .join(", ")
                    : "Sem dificuldades graves"}
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => setSelectedStudent(st)}
                    className="rounded-md border border-[var(--hairline-strong)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
                  >
                    Inspecionar
                  </button>
                </td>
              </tr>
            ))}
          </ResponsiveTable>
        )}
      </section>

      {/* Student Detail Modal */}
      <ModalDialog
        open={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent?.displayName || "Detalhes do aluno"}
        description={
          selectedStudent
            ? `Desempenho geral: ${formatPct(selectedStudent.overallPct)} · ${selectedStudent.assessmentsCompleted} avaliações concluídas`
            : undefined
        }
        size="lg"
      >
        {selectedStudent ? (
          <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-xs font-medium text-[var(--mastery-critical)]">
                  Tópicos que exigem reforço
                </p>
                {selectedStudent.weakTopics.length === 0 ? (
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Nenhum tópico abaixo de 60%
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1 text-xs text-[var(--ink-primary)]">
                    {selectedStudent.weakTopics.map((w) => (
                      <li key={w.topicId} className="flex justify-between">
                        <span>{w.title}</span>
                        <span className="font-mono-num">{formatPct(w.avgPct)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-3">
                <p className="text-xs font-medium text-[var(--mastery-proficient)]">
                  Tópicos consolidados
                </p>
                {selectedStudent.strongTopics.length === 0 ? (
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Nenhum tópico acima de 75% ainda
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1 text-xs text-[var(--ink-primary)]">
                    {selectedStudent.strongTopics.map((s) => (
                      <li key={s.topicId} className="flex justify-between">
                        <span>{s.title}</span>
                        <span className="font-mono-num">{formatPct(s.avgPct)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-medium text-[var(--ink-muted)]">
                Histórico de respostas
              </p>
              {selectedStudentSubmissions.map((sub) => {
                const assess = assessmentMap.get(sub.assessment_id);
                const subAnswers = answers.filter(
                  (a) => a.submission_id === sub.id
                );

                return (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-[var(--ink-primary)]">
                        {assess?.title || "Avaliação"}
                      </p>
                      <span className="font-mono-num text-sm font-medium text-[var(--accent)]">
                        {formatPct(
                          sub.total_score_pct !== null
                            ? Number(sub.total_score_pct)
                            : null
                        )}
                      </span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {subAnswers.map((ans) => {
                        const q = questionMap.get(ans.question_id);
                        return (
                          <div
                            key={ans.id}
                            className="rounded-lg bg-[var(--bg-page)] p-2.5 text-xs"
                          >
                            <div className="flex justify-between gap-2 font-medium text-[var(--ink-primary)]">
                              <span>{q?.prompt || "Questão"}</span>
                              <span className="font-mono-num shrink-0">
                                {formatPct(
                                  ans.teacher_override_score ?? ans.score_pct
                                )}
                              </span>
                            </div>
                            {ans.written_answer ? (
                              <p className="mt-1 text-[var(--ink-secondary)]">
                                Resposta: {ans.written_answer}
                              </p>
                            ) : null}
                            {ans.ai_feedback ? (
                              <p className="mt-1 text-[var(--ink-muted)]">
                                {ans.ai_feedback}
                              </p>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
