import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/states";
import { cn } from "@/lib/utils";

/** A stat tile that opens the filtered case list. Colour comes with the icon and the label. */
export function KpiCard({
  label,
  value,
  href,
  icon: Icon,
  tone,
  hint,
}: {
  label: string;
  value: number | undefined;
  href: string;
  icon: LucideIcon;
  tone: "neutral" | "pending" | "process" | "transferred" | "disposed" | "danger";
  hint?: string;
}) {
  const toneClass = {
    neutral: "bg-page text-ink",
    pending: "bg-pending-bg text-pending",
    process: "bg-process-bg text-process",
    transferred: "bg-transferred-bg text-transferred",
    disposed: "bg-disposed-bg text-disposed",
    danger: "bg-danger-bg text-danger",
  }[tone];
  return (
    <Link href={href} className="group rounded-card border border-line bg-surface p-4 hover:border-accent">
      <div className="flex items-center justify-between">
        <span className={cn("flex size-8 items-center justify-center rounded-lg", toneClass)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <ArrowRight className="size-4 text-muted opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </div>
      {value === undefined ? (
        <Skeleton className="mt-3 h-9 w-16" />
      ) : (
        <p className="mt-3 text-3xl font-semibold tabular-nums">{value}</p>
      )}
      <p className="text-sm text-muted">{label}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Link>
  );
}
