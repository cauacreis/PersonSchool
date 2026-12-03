import { notFound, redirect } from "next/navigation";
import { InstitutionalPrintHeader } from "@/components/print/institutional-print-header";
import { PrintControls } from "@/components/print/print-controls";
import { MathText } from "@/components/ui/math-text";
import { loadTeacherInstitutionalHeader } from "@/lib/supabase/profile-header";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";
import { ASSESSMENT_TYPE_LABELS } from "@/lib/utils";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
} from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function PrintAssessmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ assessmentId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const auth = await getAuthenticatedTeacher();
  if (!auth.user || !auth.supabase) redirect("/login");

  const { assessmentId } = await params;
  const sp = await searchParams;
  const mode: "student" | "teacher" =
    sp.mode === "teacher" ? "teacher" : "student";

  const { data: assessmentData } = await auth.supabase
    .from("assessments")
    .select("*")
    .eq("id", assessmentId)
    .single();

  if (!assessmentData) notFound();
  const assessment = assessmentData as AssessmentRecord;

  const [{ data: cls }, { data: questionsData }, institutionalHeader] =
    await Promise.all([
      auth.supabase
        .from("classes")
        .select("title, subject, education_level")
        .eq("id", assessment.class_id)
        .single(),
      auth.supabase
        .from("assessment_questions")
        .select("*")
        .eq("assessment_id", assessment.id)
        .order("order_index", { ascending: true }),
      loadTeacherInstitutionalHeader(auth.supabase, auth.user.id),
    ]);

  const questions = (
    (questionsData || []) as AssessmentQuestionRecord[]
  ).filter((q) => !q.target_submission_id);

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <PrintControls
        backHref={`/turmas/${assessment.class_id}/avaliacoes`}
        mode={mode}
        basePath={`/print/assessment/${assessment.id}`}
        docxHref={`/api/export/docx/assessment/${assessment.id}?mode=${mode}`}
        docxLabel={mode === "teacher" ? "Professor .docx" : "Aluno .docx"}
      />

      <article className="print-sheet mx-auto my-8 max-w-[210mm] rounded-xl border border-[var(--hairline)] bg-white p-10 text-[#111111] shadow-sm">
        <InstitutionalPrintHeader header={institutionalHeader} />
        <header className="border-b border-[#d4d4d4] pb-4">
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-xs font-medium text-[#555555]">
              {cls?.subject} · {cls?.title} ·{" "}
              {ASSESSMENT_TYPE_LABELS[assessment.assessment_type]}
            </p>
            <span className="font-mono-num text-xs text-[#555555]">
              {mode === "teacher" ? "Gabarito do Professor" : `Código: ${assessment.share_code}`}
            </span>
          </div>
          <h1 className="mt-2 font-editorial text-2xl font-normal text-[#111111]">
            {assessment.title}
          </h1>
          {mode === "student" ? (
            <div className="mt-4 grid grid-cols-3 gap-4 border-t border-[#e5e5e5] pt-3 text-xs">
              <div className="col-span-2">
                Nome: ___________________________________________________
              </div>
              <div>Data: ____/____/______</div>
            </div>
          ) : null}
          {assessment.instructions ? (
            <p className="mt-3 text-xs leading-relaxed text-[#444444]">
              {assessment.instructions}
            </p>
          ) : null}
        </header>

        <section className="mt-6 space-y-6">
          {questions.map((q, idx) => (
            <div key={q.id} className="print-avoid-break">
              <p className="text-sm font-medium leading-relaxed">
                <span className="font-mono-num mr-1.5">{idx + 1}.</span>
                <MathText text={q.prompt} />{" "}
                <span className="font-mono-num text-xs font-normal text-[#666666]">
                  ({q.points} pt)
                </span>
              </p>

              {q.image_url ? (
                <figure className="my-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={q.image_url}
                    alt={q.image_caption || `Imagem da questão ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="max-h-60 rounded border border-[#d4d4d4] object-contain"
                  />
                  {q.image_caption &&
                  !q.image_caption.startsWith("Sugestão de imagem:") ? (
                    <figcaption className="mt-1 text-[11px] text-[#555555]">
                      {q.image_caption}
                    </figcaption>
                  ) : null}
                </figure>
              ) : null}

              {q.question_type === "multiple_choice" &&
              Array.isArray(q.options) ? (
                <ul className="mt-2.5 space-y-1.5 pl-4 text-sm">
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
                        <span className="font-mono-num mr-2">
                          ({String.fromCharCode(65 + oIdx)})
                        </span>
                        <MathText text={opt.label} />
                        {mode === "teacher" && isCorrect
                          ? " [Correta]"
                          : ""}
                      </li>
                    );
                  })}
                </ul>
              ) : mode === "student" ? (
                <div className="mt-3 space-y-4 pt-2">
                  <div className="border-b border-[#cccccc]" />
                  <div className="border-b border-[#cccccc]" />
                  <div className="border-b border-[#cccccc]" />
                  <div className="border-b border-[#cccccc]" />
                </div>
              ) : (
                <div className="mt-2 rounded border border-[#d4d4d4] bg-[#fafafa] p-3 text-xs space-y-1">
                  <p>
                    <strong>Resposta esperada: </strong>
                    <MathText text={q.expected_answer || ""} />
                  </p>
                  {q.rubric ? (
                    <>
                      <p>
                        <strong>Critério completo (85-100): </strong>
                        <MathText text={q.rubric.excellent} />
                      </p>
                      <p>
                        <strong>Critério parcial (40-84): </strong>
                        <MathText text={q.rubric.partial} />
                      </p>
                    </>
                  ) : null}
                </div>
              )}
            </div>
          ))}
        </section>
      </article>
    </div>
  );
}
