import { notFound, redirect } from "next/navigation";
import { PrintControls } from "@/components/print/print-controls";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";
import { EMPHASIS_LABELS, LESSON_TYPE_LABELS } from "@/lib/utils";
import type { LessonRecord } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function PrintLessonPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const auth = await getAuthenticatedTeacher();
  if (!auth.user || !auth.supabase) redirect("/login");

  const { lessonId } = await params;
  const { data: lessonData } = await auth.supabase
    .from("lessons")
    .select("*")
    .eq("id", lessonId)
    .single();

  if (!lessonData) notFound();
  const lesson = lessonData as LessonRecord;

  const [{ data: cls }, { data: unit }] = await Promise.all([
    auth.supabase
      .from("classes")
      .select("title, subject")
      .eq("id", lesson.class_id)
      .single(),
    auth.supabase
      .from("roadmap_units")
      .select("title, essential_question")
      .eq("id", lesson.unit_id)
      .single(),
  ]);

  const plan = lesson.plan_content;

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <PrintControls
        backHref={`/turmas/${lesson.class_id}/roadmap`}
        mode="teacher"
        basePath={`/print/lesson/${lesson.id}`}
        allowTeacherToggle={false}
      />

      <article className="print-sheet mx-auto my-8 max-w-[210mm] rounded-xl border border-[var(--hairline)] bg-white p-10 text-[#111111] shadow-sm">
        <header className="border-b border-[#d4d4d4] pb-4">
          <p className="text-xs text-[#555555]">
            {cls?.subject} · {cls?.title} · {unit?.title}
          </p>
          <h1 className="mt-1 font-editorial text-2xl font-normal">
            Aula {lesson.lesson_number}: {lesson.title}
          </h1>
          <p className="mt-1 font-mono-num text-xs text-[#555555]">
            {LESSON_TYPE_LABELS[lesson.lesson_type]} ·{" "}
            {EMPHASIS_LABELS[lesson.emphasis]} · {lesson.duration_min} minutos
          </p>
          <p className="mt-2 text-xs text-[#444444]">
            <strong>Base diagnóstica: </strong>
            {lesson.diagnostic_rationale}
          </p>
        </header>

        {!plan ? (
          <p className="mt-6 text-sm text-[#555555]">
            Esta aula ainda não teve o plano detalhado em 5 blocos gerado.
          </p>
        ) : (
          <div className="mt-6 space-y-6 text-sm leading-relaxed">
            <section className="print-avoid-break">
              <h2 className="text-base font-semibold">Objetivos de aprendizagem</h2>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                {plan.objectives.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            </section>

            <section className="print-avoid-break">
              <h2 className="text-base font-semibold">
                1. Aquecimento e recuperação ({plan.warmupRetrieval.durationMin} min)
              </h2>
              <p className="mt-1">{plan.warmupRetrieval.activity}</p>
              <p className="mt-1 text-xs text-[#444444]">
                Conexão prévia: {plan.warmupRetrieval.priorTopicConnection}
              </p>
              <ol className="mt-2 list-decimal pl-5 space-y-1">
                {plan.warmupRetrieval.questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ol>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold">
                2. Exposição guiada ({plan.guidedInstruction.durationMin} min)
              </h2>
              {plan.guidedInstruction.chunks.map((c, i) => (
                <div
                  key={i}
                  className="print-avoid-break rounded border border-[#d4d4d4] p-3 text-xs space-y-1"
                >
                  <p className="text-sm font-semibold">{c.title}</p>
                  <p>{c.explanation}</p>
                  <p>
                    <strong>Lacuna endereçada:</strong> {c.misconceptionAddressed}
                  </p>
                  <p>
                    <strong>Exemplo resolvido:</strong> {c.workedExample}
                  </p>
                  <p>
                    <strong>Anotações de quadro:</strong> {c.boardNotes}
                  </p>
                </div>
              ))}
            </section>

            <section className="print-avoid-break space-y-2">
              <h2 className="text-base font-semibold">
                3. Prática ativa e Exit Ticket ({plan.activePractice.durationMin} min)
              </h2>
              {plan.activePractice.activities.map((a, i) => (
                <div key={i} className="text-xs">
                  <p className="font-medium">
                    {i + 1}. [{a.difficulty}] {a.prompt}
                  </p>
                  <p className="text-[#444444]">Gabarito: {a.expectedSolution}</p>
                </div>
              ))}
              <div className="mt-2 rounded border border-[#14534B] p-2.5 text-xs">
                <p>
                  <strong>Exit Ticket:</strong> {plan.activePractice.exitTicket.question}
                </p>
                <p>
                  <strong>Critério de domínio:</strong>{" "}
                  {plan.activePractice.exitTicket.masteryCriteria}
                </p>
              </div>
            </section>

            <section className="print-avoid-break text-xs space-y-1">
              <h2 className="text-base font-semibold">
                4. Tarefa, diferenciação e revisão espaçada
              </h2>
              <p>
                <strong>Tarefa:</strong> {plan.homeworkAndSpacing.homeworkSummary}
              </p>
              <p>
                <strong>Apoio:</strong> {plan.homeworkAndSpacing.differentiationSupport}
              </p>
              <p>
                <strong>Desafio:</strong> {plan.homeworkAndSpacing.differentiationChallenge}
              </p>
              <p>
                <strong>Retomada espaçada:</strong>{" "}
                {plan.homeworkAndSpacing.spacedReviewHook}
              </p>
            </section>
          </div>
        )}
      </article>
    </div>
  );
}
