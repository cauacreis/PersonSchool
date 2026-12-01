import { notFound, redirect } from "next/navigation";
import { RoadmapWorkspace } from "@/components/class-workspace/roadmap-workspace";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ClassRoadmapPage({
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
    <RoadmapWorkspace
      classRecord={workspace.classRecord}
      topics={workspace.topics}
      initialUnits={workspace.units}
      initialLessons={workspace.lessons}
      assessments={workspace.assessments}
      mastery={workspace.mastery}
    />
  );
}
