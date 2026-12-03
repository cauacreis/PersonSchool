import { CardSkeleton, Skeleton } from "@/components/ui/skeleton";

export default function StudentAssessmentLoading() {
  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <div className="h-14 border-b border-[var(--hairline)] bg-[var(--bg-card)]" />
      <main className="mx-auto max-w-2xl px-4 py-8 space-y-4">
        <CardSkeleton lines={4} />
        <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6 space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </main>
    </div>
  );
}
