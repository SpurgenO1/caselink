import { AlertTriangle, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

/** Grey placeholder in the shape of the content that is coming. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-pulse rounded-md bg-line/70", className)} />;
}

/** A few lines of placeholder text inside a card or list. */
export function SkeletonLines({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("space-y-2.5", className)} role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-3.5", i === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}

/** Placeholder for a whole page while its data loads. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <div className="rounded-card border border-line bg-surface p-6"><SkeletonLines lines={4} /></div>
          <div className="rounded-card border border-line bg-surface p-6"><SkeletonLines lines={6} /></div>
        </div>
        <div className="rounded-card border border-line bg-surface p-6"><SkeletonLines lines={5} /></div>
      </div>
    </div>
  );
}

/** Retrying a record that does not exist cannot help, so those errors get no button. */
export function retryUnlessMissing(error: unknown, retry: () => void) {
  return (error as { status?: number } | null)?.status === 404 ? undefined : retry;
}

/** What went wrong, in plain words, with a way to try again. */
export function ErrorState({ message, onRetry, className }: { message?: string; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-3 rounded-card border border-danger/30 bg-danger-bg p-4 text-sm text-danger", className)} role="alert">
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">{message ?? "Something went wrong while loading this."}</span>
      {onRetry && (
        <button onClick={onRetry} className="inline-flex items-center gap-1 font-medium underline underline-offset-2">
          <RotateCcw className="size-3.5" aria-hidden /> Try again
        </button>
      )}
    </div>
  );
}
