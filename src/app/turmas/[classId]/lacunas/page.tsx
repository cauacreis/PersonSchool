import { notFound, redirect } from "next/navigation";
import { MasteryMapView } from "@/components/class-workspace/mastery-map-view";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ClassLacunasPage({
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
    <MasteryMapView
      classRecord={workspace.classRecord}
      mastery={workspace.mastery}
      assessments={workspace.assessments}
      questions={workspace.questions}
      submissions={workspace.submissions}
      answers={workspace.answers}
    />
  );
}
