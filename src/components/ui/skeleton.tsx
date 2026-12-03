import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-lg bg-[var(--bg-raised)]/80",
        className
      )}
    />
  );
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-6 space-y-3">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-6 w-2/3" />
      <div className="space-y-2 pt-2">
        {Array.from({ length: lines }).map((_, idx) => (
          <Skeleton
            key={idx}
            className={cn("h-3.5", idx === lines - 1 ? "w-4/5" : "w-full")}
          />
        ))}
      </div>
    </div>
  );
}
