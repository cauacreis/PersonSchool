import { notFound, redirect } from "next/navigation";
import { InstitutionalPrintHeader } from "@/components/print/institutional-print-header";
import { PrintControls } from "@/components/print/print-controls";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { loadTeacherInstitutionalHeader } from "@/lib/supabase/profile-header";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";
import { EMPHASIS_LABELS, LESSON_TYPE_LABELS, formatPct } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PrintRoadmapPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const auth = await getAuthenticatedTeacher();
  if (!auth.user || !auth.supabase) redirect("/login");

  const { classId } = await params;
  const [workspace, institutionalHeader] = await Promise.all([
    loadClassWorkspaceData(auth.supabase, classId),
    loadTeacherInstitutionalHeader(auth.supabase, auth.user.id),
  ]);
  if (!workspace) notFound();

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <PrintControls
        backHref={`/turmas/${classId}/roadmap`}
        mode="teacher"
        basePath={`/print/roadmap/${classId}`}
        allowTeacherToggle={false}
        docxHref={`/api/export/docx/roadmap/${classId}`}
        docxLabel="Baixar .docx"
      />

      <article className="print-sheet mx-auto my-8 max-w-[210mm] rounded-xl border border-[var(--hairline)] bg-white p-10 text-[#111111] shadow-sm">
        <InstitutionalPrintHeader header={institutionalHeader} />
        <header className="border-b border-[#d4d4d4] pb-4">
          <p className="text-xs text-[#555555]">
            {workspace.classRecord.subject} · {workspace.classRecord.education_level || "Planejamento do Período"}
          </p>
          <h1 className="mt-1 font-editorial text-2xl font-normal">
            Plano de Aulas — {workspace.classRecord.title}
          </h1>
          <p className="mt-1 font-mono-num text-xs text-[#555555]">
            {workspace.lessons.length} aulas · {workspace.classRecord.lesson_duration_min} min ·{" "}
            {workspace.classRecord.lessons_per_week ?? 2} aulas/semana
            {(workspace.classRecord.consecutive_lessons ?? 1) > 1
              ? ` (${workspace.classRecord.consecutive_lessons} seguidas)`
              : ""}{" "}
            · Média atual: {formatPct(workspace.mastery.classAveragePct)}
          </p>
        </header>

        <div className="mt-6 space-y-6">
          {workspace.units.map((unit, idx) => {
            const unitLessons = workspace.lessons.filter(
              (l) => l.unit_id === unit.id
            );
            return (
              <section key={unit.id} className="print-avoid-break">
                <h2 className="text-base font-semibold">
                  Unidade {idx + 1}: {unit.title}
                </h2>
                {unit.essential_question ? (
                  <p className="text-xs text-[#444444]">
                    Pergunta essencial: {unit.essential_question}
                  </p>
                ) : null}

                <table className="mt-2 w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#cccccc] text-left text-[#555555]">
                      <th className="py-1.5 pr-2">Aula</th>
                      <th className="py-1.5 pr-2">Tema</th>
                      <th className="py-1.5 pr-2">Tipo</th>
                      <th className="py-1.5 pr-2">Ênfase</th>
                      <th className="py-1.5">Justificativa diagnóstica</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unitLessons.map((l) => (
                      <tr key={l.id} className="border-b border-[#eeeeee] align-top">
                        <td className="py-2 pr-2 font-mono-num">
                          {l.lesson_number}
                        </td>
                        <td className="py-2 pr-2 font-medium">{l.title}</td>
                        <td className="py-2 pr-2">
                          {LESSON_TYPE_LABELS[l.lesson_type]}
                        </td>
                        <td className="py-2 pr-2">
                          {EMPHASIS_LABELS[l.emphasis]}
                        </td>
                        <td className="py-2 text-[#444444]">
                          {l.diagnostic_rationale}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            );
          })}
        </div>
      </article>
    </div>
  );
}
