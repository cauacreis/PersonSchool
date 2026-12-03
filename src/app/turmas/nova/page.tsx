import { redirect } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { NewClassWizard } from "@/components/wizard/new-class-wizard";
import { getAuthenticatedTeacher } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function NovaTurmaPage({
  searchParams,
}: {
  searchParams: Promise<{
    subject?: string;
    level?: string;
    topic?: string;
    duration?: string;
  }>;
}) {
  const auth = await getAuthenticatedTeacher();
  if (!auth.missingEnv && !auth.user) {
    redirect("/login");
  }

  const sp = await searchParams;
  const parsedDuration = sp.duration ? Number(sp.duration) : NaN;
  const initialDuration =
    Number.isFinite(parsedDuration) && parsedDuration >= 15 && parsedDuration <= 240
      ? Math.round(parsedDuration)
      : undefined;

  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <AppHeader
        teacherName={auth.user?.email}
        showNewClass={false}
      />
      <main>
        <NewClassWizard
          initialSubject={sp.subject?.slice(0, 120)}
          initialLevel={sp.level?.slice(0, 120)}
          initialTopic={sp.topic?.slice(0, 500)}
          initialDuration={initialDuration}
        />
      </main>
    </div>
  );
}
