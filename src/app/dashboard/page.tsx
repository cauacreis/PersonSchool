import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus, Zap } from "lucide-react";
import { AccountPrivacyControls } from "@/components/dashboard/account-privacy-controls";
import { DashboardClassGrid } from "@/components/dashboard/dashboard-class-grid";
import { InstitutionalHeaderCard } from "@/components/dashboard/institutional-header-card";
import { TimeSavedCard } from "@/components/dashboard/time-saved-card";
import { AppHeader } from "@/components/layout/app-header";
import { classifyMasteryBand } from "@/lib/analytics/mastery";
import { normalizeTimeBaseline } from "@/lib/analytics/time-saved";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";
import { isMissingTableError } from "@/lib/supabase/schema-compat";
import { formatPct } from "@/lib/utils";
import type { ClassRecord, ProfileRecord } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const auth = await getAuthenticatedTeacher();

  if (auth.missingEnv) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-20">
        <div className="rounded-2xl border border-[var(--hairline-strong)] bg-[var(--bg-card)] p-8">
          <h1 className="font-editorial text-2xl font-normal text-[var(--ink-primary)]">
            Configuração pendente
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Adicione suas credenciais do Supabase e da API do Google Gemini em{" "}
            <code className="rounded bg-[var(--bg-raised)] px-1.5 py-0.5 font-mono-num text-xs">
              .env.local
            </code>{" "}
            e aplique a migration SQL para iniciar o painel do professor.
          </p>
        </div>
      </main>
    );
  }

  if (!auth.user || !auth.supabase) {
    redirect("/login");
  }

  const [{ data: profileData }, { data: classesData }, quickLessonsRes] =
    await Promise.all([
      auth.supabase
        .from("profiles")
        .select("*")
        .eq("id", auth.user.id)
        .maybeSingle(),
      auth.supabase
        .from("classes")
        .select("*")
        .order("updated_at", { ascending: false }),
      auth.supabase
        .from("quick_lessons")
        .select("id, created_at")
        .eq("teacher_id", auth.user.id),
    ]);

  const profile = (profileData || null) as ProfileRecord | null;
  const quickLessonsRows =
    quickLessonsRes.error && isMissingTableError(quickLessonsRes.error)
      ? []
      : (quickLessonsRes.data || []) as { id: string; created_at: string }[];

  const classes = (classesData || []) as ClassRecord[];
  const classIds = classes.map((c) => c.id);

  let studentsRows: { id: string; class_id: string }[] = [];
  let lessonsRows: {
    id: string;
    class_id: string;
    status: string;
    created_at: string;
    updated_at: string;
  }[] = [];
  let assessmentsRows: {
    id: string;
    class_id: string;
    assessment_type: string;
    status: string;
    created_at: string;
  }[] = [];
  let submissionsRows: {
    id: string;
    assessment_id: string;
    status: string;
    total_score_pct: number | null;
  }[] = [];
  let openEndedAnswersRows: {
    id: string;
    written_answer: string | null;
    score_pct: number | null;
    updated_at: string;
  }[] = [];

  if (classIds.length > 0) {
    const [sRes, lRes, aRes] = await Promise.all([
      auth.supabase
        .from("students")
        .select("id, class_id")
        .in("class_id", classIds),
      auth.supabase
        .from("lessons")
        .select("id, class_id, status, created_at, updated_at")
        .in("class_id", classIds),
      auth.supabase
        .from("assessments")
        .select("id, class_id, assessment_type, status, created_at")
        .in("class_id", classIds),
    ]);

    studentsRows = sRes.data || [];
    lessonsRows = lRes.data || [];
    assessmentsRows = aRes.data || [];

    const assessmentIds = assessmentsRows.map((a) => a.id);
    if (assessmentIds.length > 0) {
      const subRes = await auth.supabase
        .from("submissions")
        .select("id, assessment_id, status, total_score_pct")
        .in("assessment_id", assessmentIds);
      submissionsRows = subRes.data || [];

      const submissionIds = submissionsRows.map((s) => s.id);
      if (submissionIds.length > 0) {
        const ansRes = await auth.supabase
          .from("submission_answers")
          .select("id, written_answer, score_pct, updated_at")
          .in("submission_id", submissionIds)
          .not("written_answer", "is", null)
          .not("score_pct", "is", null);
        openEndedAnswersRows = ansRes.data || [];
      }
    }
  }

  const assessmentClassMap = new Map(
    assessmentsRows.map((a) => [a.id, a.class_id])
  );

  const classStats = classes.map((cls) => {
    const classStudents = studentsRows.filter((s) => s.class_id === cls.id);
    const classLessons = lessonsRows.filter((l) => l.class_id === cls.id);
    const detailedLessons = classLessons.filter(
      (l) => l.status === "detailed" || l.status === "taught"
    ).length;

    const classSubs = submissionsRows.filter(
      (sub) =>
        assessmentClassMap.get(sub.assessment_id) === cls.id &&
        (sub.status === "submitted" || sub.status === "graded") &&
        sub.total_score_pct !== null
    );
    const avgPct =
      classSubs.length > 0
        ? classSubs.reduce((acc, s) => acc + Number(s.total_score_pct || 0), 0) /
          classSubs.length
        : null;

    return {
      cls,
      studentCount: classStudents.length,
      detailedLessons,
      plannedLessons: classLessons.length,
      avgPct,
      band: avgPct === null ? ("unmeasured" as const) : classifyMasteryBand(avgPct),
    };
  });

  const activeClassesCount = classes.filter((c) => c.status !== "archived").length;
  const totalStudentsCount = studentsRows.length;
  const totalDetailedLessons = lessonsRows.filter(
    (l) => l.status === "detailed" || l.status === "taught"
  ).length;
  const measuredScores = submissionsRows
    .filter((s) => s.total_score_pct !== null)
    .map((s) => Number(s.total_score_pct));
  const overallAvg =
    measuredScores.length > 0
      ? measuredScores.reduce((a, b) => a + b, 0) / measuredScores.length
      : null;

  const now = new Date();
  const monthStartIso = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  ).toISOString();

  const detailedLessonsAll = lessonsRows.filter(
    (l) => l.status === "detailed" || l.status === "taught"
  );
  const gradedWrittenAll = openEndedAnswersRows.filter(
    (a) => Boolean(a.written_answer?.trim()) && a.score_pct !== null
  );

  const monthCounts = {
    detailedLessons: detailedLessonsAll.filter(
      (l) => (l.updated_at || l.created_at) >= monthStartIso
    ).length,
    quickLessons: quickLessonsRows.filter(
      (q) => q.created_at >= monthStartIso
    ).length,
    generatedAssessments: assessmentsRows.filter(
      (a) => a.created_at >= monthStartIso
    ).length,
    aiGradedOpenEndedAnswers: gradedWrittenAll.filter(
      (a) => a.updated_at >= monthStartIso
    ).length,
  };

  const totalCounts = {
    detailedLessons: detailedLessonsAll.length,
    quickLessons: quickLessonsRows.length,
    generatedAssessments: assessmentsRows.length,
    aiGradedOpenEndedAnswers: gradedWrittenAll.length,
  };

  const initialBaseline = normalizeTimeBaseline(profile?.time_baseline);

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <AppHeader teacherName={profile?.full_name || auth.user.email} />

      <main className="mx-auto max-w-[1440px] px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-editorial text-3xl font-normal text-[var(--ink-primary)]">
              Painel de turmas
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Acompanhe diagnósticos recebidos, dificuldades da turma e planos de aula.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/aulas/rapida"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-raised)]"
            >
              <Zap className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.5} />
              <span>Aula avulsa rápida</span>
            </Link>
            <Link
              href="/turmas/nova"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              <span>Criar nova turma</span>
            </Link>
          </div>
        </div>

        {/* Compact KPI row */}
        <section
          aria-label="Indicadores gerais"
          className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
            <p className="text-xs text-[var(--ink-muted)]">Turmas ativas</p>
            <p className="mt-2 font-mono-num text-3xl font-medium text-[var(--ink-primary)]">
              {activeClassesCount}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              {classes.length} no total
            </p>
          </div>

          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
            <p className="text-xs text-[var(--ink-muted)]">Alunos registrados</p>
            <p className="mt-2 font-mono-num text-3xl font-medium text-[var(--ink-primary)]">
              {totalStudentsCount}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              {submissionsRows.length} envios recebidos
            </p>
          </div>

          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
            <p className="text-xs text-[var(--ink-muted)]">Domínio médio</p>
            <p className="mt-2 font-mono-num text-3xl font-medium text-[var(--ink-primary)]">
              {formatPct(overallAvg)}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Entre todas as avaliações
            </p>
          </div>

          <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
            <p className="text-xs text-[var(--ink-muted)]">Aulas detalhadas</p>
            <p className="mt-2 font-mono-num text-3xl font-medium text-[var(--ink-primary)]">
              {totalDetailedLessons}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              {lessonsRows.length} aulas mapeadas
            </p>
          </div>
        </section>

        <TimeSavedCard
          monthCounts={monthCounts}
          totalCounts={totalCounts}
          initialBaseline={initialBaseline}
        />

        {/* Class cards */}
        <section aria-label="Lista de turmas" className="mt-8">
          <DashboardClassGrid initialItems={classStats} />
        </section>

        <InstitutionalHeaderCard
          initialFullName={profile?.full_name || ""}
          initialInstitution={profile?.institution || ""}
          initialHeaderNote={
            (profile as { docx_header_note?: string | null } | null)
              ?.docx_header_note || ""
          }
          initialEducationLevel={profile?.default_education_level || ""}
        />

        <AccountPrivacyControls />
      </main>
    </div>
  );
}
