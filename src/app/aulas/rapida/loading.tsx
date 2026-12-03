import { CardSkeleton, Skeleton } from "@/components/ui/skeleton";

export default function QuickLessonLoading() {
  return (
    <div className="min-h-dvh bg-[var(--bg-page)]">
      <div className="h-16 border-b border-[var(--hairline)] bg-[var(--bg-card)]" />
      <main className="mx-auto max-w-5xl px-6 py-8 space-y-6">
        <Skeleton className="h-9 w-72" />
        <CardSkeleton lines={5} />
        <CardSkeleton lines={4} />
      </main>
    </div>
  );
}
