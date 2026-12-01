import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { NewClassWizard } from "@/components/wizard/new-class-wizard";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function NovaTurmaPage() {
  const auth = await getAuthenticatedTeacher();
  if (!auth.missingEnv && !auth.user) {
    redirect("/login");
  }

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <AppHeader
        teacherName={auth.user?.email}
        showNewClass={false}
      />
      <main>
        <NewClassWizard />
      </main>
    </div>
  );
}
