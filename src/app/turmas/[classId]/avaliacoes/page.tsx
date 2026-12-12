import { notFound, redirect } from "next/navigation";
import { AssessmentsHub } from "@/components/class-workspace/assessments-hub";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ClassAvaliacoesPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const auth = await getAuthenticatedTeacher();
  if (!auth.user || !auth.supabase) redirect("/login");

  const { classId } = await params;
  const workspace = await loadClassWorkspaceData(auth.supabase, classId);
  if (!workspace) notFound();

  return (
    <AssessmentsHub
      classRecord={workspace.classRecord}
      topics={workspace.topics}
      units={workspace.units}
      lessons={workspace.lessons}
      initialAssessments={workspace.assessments}
      initialQuestions={workspace.questions}
      initialSubmissions={workspace.submissions}
      initialAnswers={workspace.answers}
      students={workspace.students}
      mastery={workspace.mastery}
    />
  );
}
