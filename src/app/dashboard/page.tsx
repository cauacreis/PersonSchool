import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BookOpen, Plus, Zap } from "lucide-react";
import { AccountPrivacyControls } from "@/components/dashboard/account-privacy-controls";
import { InstitutionalHeaderCard } from "@/components/dashboard/institutional-header-card";
import { AppHeader } from "@/components/layout/app-header";
import { MasteryBadge } from "@/components/ui/mastery-margin";
import { classifyMasteryBand } from "@/lib/analytics/mastery";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";
import { CLASS_STATUS_LABELS, formatDateBR, formatPct } from "@/lib/utils";
import type { ClassRecord } from "@/types/domain";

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

  const [{ data: profile }, { data: classesData }] = await Promise.all([
    auth.supabase
      .from("profiles")
      .select("*")
      .eq("id", auth.user.id)
      .maybeSingle(),
    auth.supabase
      .from("classes")
      .select("*")
      .order("updated_at", { ascending: false }),
  ]);

  const classes = (classesData || []) as ClassRecord[];
  const classIds = classes.map((c) => c.id);

  let studentsRows: { id: string; class_id: string }[] = [];
  let lessonsRows: { id: string; class_id: string; status: string }[] = [];
  let assessmentsRows: {
    id: string;
    class_id: string;
    assessment_type: string;
    status: string;
  }[] = [];
  let submissionsRows: {
    id: string;
    assessment_id: string;
    status: string;
    total_score_pct: number | null;
  }[] = [];

  if (classIds.length > 0) {
    const [sRes, lRes, aRes] = await Promise.all([
      auth.supabase
        .from("students")
        .select("id, class_id")
        .in("class_id", classIds),
      auth.supabase
        .from("lessons")
        .select("id, class_id, status")
        .in("class_id", classIds),
      auth.supabase
        .from("assessments")
        .select("id, class_id, assessment_type, status")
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

        {/* Class cards */}
        <section aria-label="Lista de turmas" className="mt-8">
          {classStats.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--hairline-strong)] bg-[var(--bg-card)] p-12 text-center">
              <BookOpen
                className="mx-auto h-8 w-8 text-[var(--ink-muted)]"
                strokeWidth={1.5}
              />
              <h2 className="mt-4 text-lg font-medium text-[var(--ink-primary)]">
                Nenhuma turma criada ainda
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
                Informe uma ementa ou tema de estudo para gerar o diagnóstico inicial da turma e montar todo o semestre.
              </p>
              <Link
                href="/turmas/nova"
                className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} />
                <span>Criar primeira turma</span>
              </Link>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {classStats.map((item) => (
                <Link
                  key={item.cls.id}
                  href={`/turmas/${item.cls.id}`}
                  className="mastery-margin group flex flex-col justify-between rounded-xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5 transition-colors hover:border-[var(--hairline-strong)] hover:bg-[var(--bg-surface)]"
                  data-band={item.band}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-xs font-medium text-[var(--ink-muted)]">
                        {item.cls.subject}
                        {item.cls.education_level
                          ? ` · ${item.cls.education_level}`
                          : ""}
                      </span>
                      <span className="rounded bg-[var(--bg-raised)] px-2 py-0.5 text-xs text-[var(--ink-secondary)]">
                        {CLASS_STATUS_LABELS[item.cls.status]}
                      </span>
                    </div>

                    <h2 className="mt-2 text-lg font-medium text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                      {item.cls.title}
                    </h2>

                    <div className="mt-3">
                      <MasteryBadge band={item.band} scorePct={item.avgPct} />
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[var(--hairline)] pt-3 text-xs text-[var(--ink-secondary)]">
                    <div className="flex items-center gap-4 font-mono-num">
                      <span>{item.studentCount} alunos</span>
                      <span>
                        {item.detailedLessons}/{item.cls.total_lessons} aulas
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--accent)]">
                      <span>Abrir</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                    Atualizada em {formatDateBR(item.cls.updated_at)}
                  </p>
                </Link>
              ))}
            </div>
          )}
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
