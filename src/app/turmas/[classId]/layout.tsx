import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { ClassNav } from "@/components/class-workspace/class-nav";
import { AppHeader } from "@/components/layout/app-header";
import { MasteryBadge } from "@/components/ui/mastery-margin";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { classifyMasteryBand } from "@/lib/analytics/mastery";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ClassWorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ classId: string }>;
}) {
  const auth = await getAuthenticatedTeacher();
  if (!auth.missingEnv && (!auth.user || !auth.supabase)) {
    redirect("/login");
  }
  if (!auth.supabase) {
    redirect("/dashboard");
  }

  const { classId } = await params;
  const workspace = await loadClassWorkspaceData(auth.supabase, classId);
  if (!workspace) {
    notFound();
  }

  const band =
    workspace.mastery.classAveragePct === null
      ? "unmeasured"
      : classifyMasteryBand(workspace.mastery.classAveragePct);

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <AppHeader teacherName={auth.user?.email} />

      <div className="border-b border-[var(--hairline)] bg-[var(--bg-card)]">
        <div className="mx-auto max-w-[1440px] px-6 pt-5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--ink-muted)]">
            <Link href="/dashboard" className="hover:text-[var(--ink-primary)]">
              Minhas turmas
            </Link>
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="text-[var(--ink-secondary)]">
              {workspace.classRecord.subject}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-4 pb-4">
            <div>
              <h1 className="font-editorial text-2xl font-normal text-[var(--ink-primary)] sm:text-3xl">
                {workspace.classRecord.title}
              </h1>
              <p className="mt-1 font-mono-num text-xs text-[var(--ink-muted)]">
                {workspace.classRecord.total_lessons} aulas ·{" "}
                {workspace.classRecord.lesson_duration_min} min ·{" "}
                {workspace.classRecord.lessons_per_week ?? 2} aulas/sem ·{" "}
                {workspace.topics.length} tópicos ·{" "}
                {workspace.mastery.totalStudents} alunos
              </p>
            </div>

            <div className="flex items-center gap-3">
              <MasteryBadge
                band={band}
                scorePct={workspace.mastery.classAveragePct}
              />
            </div>
          </div>

          <ClassNav classId={classId} />
        </div>
      </div>

      <main className="mx-auto max-w-[1440px] px-6 py-8">{children}</main>
    </div>
  );
}
