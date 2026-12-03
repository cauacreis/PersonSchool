import { notFound, redirect } from "next/navigation";
import { InstitutionalPrintHeader } from "@/components/print/institutional-print-header";
import { PrintControls } from "@/components/print/print-controls";
import { MathText } from "@/components/ui/math-text";
import { loadTeacherInstitutionalHeader } from "@/lib/supabase/profile-header";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";
import { EMPHASIS_LABELS, LESSON_TYPE_LABELS } from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  LessonRecord,
} from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function PrintLessonPage({
  params,
  searchParams,
}: {
  params: Promise<{ lessonId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const auth = await getAuthenticatedTeacher();
  if (!auth.user || !auth.supabase) redirect("/login");

  const { lessonId } = await params;
  const sp = await searchParams;
  const mode: "student" | "teacher" =
    sp.mode === "student" ? "student" : "teacher";

  const { data: lessonData } = await auth.supabase
    .from("lessons")
    .select("*")
    .eq("id", lessonId)
    .single();

  if (!lessonData) notFound();
  const lesson = lessonData as LessonRecord;

  const [{ data: cls }, { data: unit }, { data: linkedAssessmentsData }, institutionalHeader] =
    await Promise.all([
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
      auth.supabase
        .from("assessments")
        .select("*")
        .eq("lesson_id", lesson.id)
        .order("created_at", { ascending: true }),
      loadTeacherInstitutionalHeader(auth.supabase, auth.user.id),
    ]);

  const linkedAssessments = (linkedAssessmentsData || []) as AssessmentRecord[];
  let linkedQuestions: AssessmentQuestionRecord[] = [];
  if (linkedAssessments.length > 0) {
    const { data: qData } = await auth.supabase
      .from("assessment_questions")
      .select("*")
      .in(
        "assessment_id",
        linkedAssessments.map((a) => a.id)
      )
      .order("order_index", { ascending: true });
    linkedQuestions = (
      (qData || []) as AssessmentQuestionRecord[]
    ).filter((q) => !q.target_submission_id);
  }

  const plan = lesson.plan_content;

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <PrintControls
        backHref={`/turmas/${lesson.class_id}/roadmap`}
        mode={mode}
        basePath={`/print/lesson/${lesson.id}`}
        allowTeacherToggle
        docxHref={`/api/export/docx/lesson/${lesson.id}?mode=${mode}`}
        docxLabel={mode === "student" ? "Baixar .docx (Aluno)" : "Baixar .docx (Professor)"}
      />

      <article className="print-sheet mx-auto my-8 max-w-[210mm] rounded-xl border border-[var(--hairline)] bg-white p-10 text-[#111111] shadow-sm">
        <InstitutionalPrintHeader header={institutionalHeader} />
        <header className="border-b border-[#d4d4d4] pb-4">
          <p className="text-xs text-[#555555]">
            {cls?.subject} · {cls?.title} · {unit?.title}
          </p>
          <h1 className="mt-1 font-editorial text-2xl font-normal">
            Aula {lesson.lesson_number}: {lesson.title}
          </h1>
          <p className="mt-1 font-mono-num text-xs text-[#555555]">
            {LESSON_TYPE_LABELS[lesson.lesson_type]} ·{" "}
            {EMPHASIS_LABELS[lesson.emphasis]} · {lesson.duration_min} minutos ·{" "}
            {mode === "teacher" ? "Versão do Professor" : "Material do Aluno"}
          </p>
          {mode === "teacher" && lesson.diagnostic_rationale ? (
            <p className="mt-2 text-xs text-[#444444]">
              <strong>Por que esta aula é importante: </strong>
              {lesson.diagnostic_rationale}
            </p>
          ) : null}
        </header>

        {!plan ? (
          <p className="mt-6 text-sm text-[#555555]">
            Esta aula ainda não teve o conteúdo completo gerado.
          </p>
        ) : (
          <div className="mt-6 space-y-6 text-sm leading-relaxed">
            <section className="print-avoid-break">
              <h2 className="text-base font-semibold">Objetivos da aula</h2>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                {plan.objectives.map((o, i) => (
                  <li key={i}>
                    <MathText text={o} />
                  </li>
                ))}
              </ul>
            </section>

            {plan.practicalFocus ? (
              <section className="print-avoid-break rounded border border-[#d4d4d4] bg-[#fafafa] p-3 text-xs">
                <h2 className="text-sm font-semibold">Atividade prática sugerida</h2>
                <p className="mt-1">
                  <MathText text={plan.practicalFocus} />
                </p>
              </section>
            ) : null}

            {plan.boardSummary ? (
              <section className="print-avoid-break rounded border border-[#14534B] p-4 text-xs space-y-1.5">
                <h2 className="text-sm font-semibold text-[#14534B]">
                  Conteúdo escrito para ensinar e passar no quadro
                </h2>
                <div className="whitespace-pre-line leading-relaxed">
                  <MathText text={plan.boardSummary} />
                </div>
              </section>
            ) : null}

            {mode === "teacher" ? (
              <section className="print-avoid-break">
                <h2 className="text-base font-semibold">
                  1. Aquecimento e revisão inicial ({plan.warmupRetrieval.durationMin} min)
                </h2>
                <p className="mt-1">
                  <MathText text={plan.warmupRetrieval.activity} />
                </p>
                <p className="mt-1 text-xs text-[#444444]">
                  Conexão anterior:{" "}
                  <MathText text={plan.warmupRetrieval.priorTopicConnection} />
                </p>
                <ol className="mt-2 list-decimal pl-5 space-y-1">
                  {plan.warmupRetrieval.questions.map((q, i) => (
                    <li key={i}>
                      <MathText text={q} />
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            <section className="space-y-3">
              <h2 className="text-base font-semibold">
                {mode === "teacher"
                  ? `2. Explicação guiada e exemplos (${plan.guidedInstruction.durationMin} min)`
                  : "Conteúdo e exemplos resolvidos"}
              </h2>
              {plan.guidedInstruction.chunks.map((c, i) => (
                <div
                  key={i}
                  className="print-avoid-break rounded border border-[#d4d4d4] p-3 text-xs space-y-1.5"
                >
                  <p className="text-sm font-semibold">{c.title}</p>
                  <p>
                    <MathText text={c.explanation} />
                  </p>
                  {mode === "teacher" ? (
                    <p>
                      <strong>Dificuldade atendida:</strong>{" "}
                      <MathText text={c.misconceptionAddressed} />
                    </p>
                  ) : null}
                  <p>
                    <strong>Exemplo resolvido:</strong>{" "}
                    <MathText text={c.workedExample} />
                  </p>
                  <p>
                    <strong>Resumo no quadro:</strong>{" "}
                    <MathText text={c.boardNotes} />
                  </p>
                </div>
              ))}
            </section>

            <section className="print-avoid-break space-y-2">
              <h2 className="text-base font-semibold">
                {mode === "teacher"
                  ? `3. Exercícios e prática em sala (${plan.activePractice.durationMin} min)`
                  : "Exercícios em sala"}
              </h2>
              {plan.activePractice.activities.map((a, i) => (
                <div key={i} className="text-xs">
                  <p className="font-medium">
                    {i + 1}. [{a.difficulty}] <MathText text={a.prompt} />
                  </p>
                  {mode === "teacher" ? (
                    <p className="text-[#444444]">
                      Gabarito: <MathText text={a.expectedSolution} />
                    </p>
                  ) : (
                    <div className="my-2 space-y-3 pt-1">
                      <div className="border-b border-[#cccccc]" />
                      <div className="border-b border-[#cccccc]" />
                    </div>
                  )}
                </div>
              ))}
              {mode === "teacher" ? (
                <div className="mt-2 rounded border border-[#14534B] p-2.5 text-xs">
                  <p>
                    <strong>Verificação rápida (fim da aula):</strong>{" "}
                    <MathText text={plan.activePractice.exitTicket.question} />
                  </p>
                  <p>
                    <strong>Como saber se entenderam:</strong>{" "}
                    <MathText
                      text={plan.activePractice.exitTicket.masteryCriteria}
                    />
                  </p>
                </div>
              ) : null}
            </section>

            {mode === "teacher" && plan.slideDeck ? (
              <section className="print-avoid-break rounded border border-[#d4d4d4] p-3 text-xs space-y-2">
                <h2 className="text-sm font-semibold">
                  Roteiro sugerido de slides
                </h2>
                <div className="space-y-1.5">
                  {plan.slideDeck.slides.map((s) => (
                    <div key={s.slideNumber}>
                      <p className="font-medium">
                        Slide {s.slideNumber}: {s.title}
                      </p>
                      <p className="text-[#444444]">
                        {s.bulletPoints.join(" · ")} (Imagem:{" "}
                        {s.visualSuggestion})
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {mode === "teacher" && plan.siapSummary ? (
              <section className="print-avoid-break rounded border border-[#d4d4d4] bg-[#fafafa] p-3 text-xs">
                <h2 className="text-sm font-semibold">
                  Registro para o SIAP / Diário de Classe
                </h2>
                <p className="mt-1">{plan.siapSummary}</p>
              </section>
            ) : null}
          </div>
        )}

        {/* Linked assessment questions on the lesson print sheet */}
        {linkedQuestions.length > 0 ? (
          <section className="mt-8 border-t border-[#d4d4d4] pt-6 space-y-4">
            <h2 className="text-base font-semibold">
              Questões da aula ({linkedQuestions.length})
            </h2>
            {linkedQuestions.map((q, idx) => (
              <div key={q.id} className="print-avoid-break text-xs space-y-1.5">
                <p className="text-sm font-medium">
                  <span className="font-mono-num mr-1.5">{idx + 1}.</span>
                  <MathText text={q.prompt} />
                </p>
                {q.image_url ? (
                  <div className="my-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={q.image_url}
                      alt={q.image_caption || `Imagem da questão ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="max-h-48 rounded border border-[#d4d4d4] object-contain"
                    />
                  </div>
                ) : null}
                {q.question_type === "multiple_choice" &&
                Array.isArray(q.options) ? (
                  <ul className="space-y-1 pl-4 text-sm">
                    {q.options.map((opt, oIdx) => {
                      const isCorrect = q.correct_option_index === oIdx;
                      return (
                        <li
                          key={oIdx}
                          className={
                            mode === "teacher" && isCorrect
                              ? "font-semibold text-[#14534B]"
                              : ""
                          }
                        >
                          ({String.fromCharCode(65 + oIdx)}){" "}
                          <MathText text={opt.label} />
                          {mode === "teacher" && isCorrect ? " [Correta]" : ""}
                        </li>
                      );
                    })}
                  </ul>
                ) : mode === "student" ? (
                  <div className="space-y-3 pt-2">
                    <div className="border-b border-[#cccccc]" />
                    <div className="border-b border-[#cccccc]" />
                    <div className="border-b border-[#cccccc]" />
                  </div>
                ) : (
                  <p className="rounded bg-[#fafafa] p-2 text-[#444444]">
                    <strong>Resposta esperada: </strong>
                    <MathText text={q.expected_answer || ""} />
                  </p>
                )}
              </div>
            ))}
          </section>
        ) : null}
      </article>
    </div>
  );
}
