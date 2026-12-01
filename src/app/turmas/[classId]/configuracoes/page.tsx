import { notFound, redirect } from "next/navigation";
import { ClassSettingsView } from "@/components/class-workspace/class-settings-view";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ClassConfiguracoesPage({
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
    <ClassSettingsView
      initialClass={workspace.classRecord}
      initialTopics={workspace.topics}
    />
  );
}
