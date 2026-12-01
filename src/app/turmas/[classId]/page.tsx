import { notFound, redirect } from "next/navigation";
import { DiagnosticWorkspace } from "@/components/class-workspace/diagnostic-workspace";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ClassDiagnosticPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const auth = await getAuthenticatedTeacher();
  if (!auth.user || !auth.supabase) redirect("/login");

  const { classId } = await params;
  const workspace = await loadClassWorkspaceData(auth.supabase, classId);
  if (!workspace) notFound();

  const diagnostic =
    workspace.assessments.find((a) => a.assessment_type === "diagnostic") ||
    null;

  const diagnosticQuestions = diagnostic
    ? workspace.questions.filter((q) => q.assessment_id === diagnostic.id)
    : [];

  const diagnosticSubmissions = diagnostic
    ? workspace.submissions.filter((s) => s.assessment_id === diagnostic.id)
    : [];

  const subIds = new Set(diagnosticSubmissions.map((s) => s.id));
  const diagnosticAnswers = workspace.answers.filter((a) =>
    subIds.has(a.submission_id)
  );

  return (
    <DiagnosticWorkspace
      classRecord={workspace.classRecord}
      topics={workspace.topics}
      diagnostic={diagnostic}
      initialQuestions={diagnosticQuestions}
      submissions={diagnosticSubmissions}
      students={workspace.students}
      answers={diagnosticAnswers}
    />
  );
}
