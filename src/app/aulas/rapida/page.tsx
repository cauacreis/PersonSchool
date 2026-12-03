import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { QuickLessonWorkspace } from "@/components/quick-lesson/quick-lesson-workspace";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function QuickLessonPage() {
  const auth = await getAuthenticatedTeacher();
  if (!auth.missingEnv && !auth.user) {
    redirect("/login");
  }

  let defaultLevel: string | null = null;
  if (auth.supabase && auth.user) {
    const { data: profile } = await auth.supabase
      .from("profiles")
      .select("default_education_level")
      .eq("id", auth.user.id)
      .maybeSingle();
    defaultLevel = profile?.default_education_level ?? null;
  }

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <div className="no-print">
        <AppHeader teacherName={auth.user?.email} />
      </div>
      <main>
        <QuickLessonWorkspace defaultEducationLevel={defaultLevel} />
      </main>
    </div>
  );
}
