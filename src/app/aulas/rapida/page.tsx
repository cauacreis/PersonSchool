import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { QuickLessonWorkspace } from "@/components/quick-lesson/quick-lesson-workspace";
import { loadTeacherInstitutionalHeader } from "@/lib/supabase/profile-header";
import { isMissingTableError } from "@/lib/supabase/schema-compat";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";
import type { QuickLessonRecord } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function QuickLessonPage() {
  const auth = await getAuthenticatedTeacher();
  if (!auth.missingEnv && !auth.user) {
    redirect("/login");
  }

  let defaultLevel: string | null = null;
  let initialHistory: QuickLessonRecord[] = [];
  let institutionalHeader = null;

  if (auth.supabase && auth.user) {
    const [{ data: profile }, historyRes, header] = await Promise.all([
      auth.supabase
        .from("profiles")
        .select("default_education_level")
        .eq("id", auth.user.id)
        .maybeSingle(),
      auth.supabase
        .from("quick_lessons")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20),
      loadTeacherInstitutionalHeader(auth.supabase, auth.user.id),
    ]);

    defaultLevel = profile?.default_education_level ?? null;
    institutionalHeader = header;
    if (!historyRes.error || !isMissingTableError(historyRes.error)) {
      initialHistory = (historyRes.data || []) as QuickLessonRecord[];
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <div className="no-print">
        <AppHeader teacherName={auth.user?.email} />
      </div>
      <main>
        <QuickLessonWorkspace
          defaultEducationLevel={defaultLevel}
          initialHistory={initialHistory}
          institutionalHeader={institutionalHeader}
        />
      </main>
    </div>
  );
}
