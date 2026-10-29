import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/states";
import { cn } from "@/lib/utils";

const tones = {
  neutral: { chip: "bg-navy text-white", bar: "bg-navy" },
  pending: { chip: "bg-pending-bg text-pending", bar: "bg-pending" },
  process: { chip: "bg-process-bg text-process", bar: "bg-process" },
  transferred: { chip: "bg-transferred-bg text-transferred", bar: "bg-transferred" },
  disposed: { chip: "bg-disposed-bg text-disposed", bar: "bg-disposed" },
  danger: { chip: "bg-danger-bg text-danger", bar: "bg-danger" },
};

/**
 * A stat tile that opens the filtered case list. With `total`, a thin bar and a percentage show
 * its share of all cases. Colour always comes with the icon and the label.
 */
export function KpiCard({
  label,
  value,
  total,
  href,
  icon: Icon,
  tone,
  hint,
}: {
  label: string;
  value: number | undefined;
  total?: number;
  href: string;
  icon: LucideIcon;
  tone: keyof typeof tones;
  hint?: string;
}) {
  const t = tones[tone];
  const share = value !== undefined && total ? Math.round((value / total) * 100) : null;
  return (
    <Link
      href={href}
      className="group flex flex-col rounded-card border border-line bg-surface p-4 shadow-card transition hover:-translate-y-px hover:border-accent/40 hover:shadow-lift"
    >
      <div className="flex items-center justify-between">
        <span className={cn("flex size-8 items-center justify-center rounded-lg", t.chip)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <ArrowUpRight className="size-4 text-muted opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </div>
      {value === undefined ? (
        <Skeleton className="mt-3 h-9 w-16" />
      ) : (
        <p className="mt-3 text-[30px] leading-none font-semibold tracking-tight tabular-nums">{value}</p>
      )}
      <p className="mt-1.5 text-sm font-medium">{label}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      {share !== null && (
        <div className="mt-auto pt-3">
          <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden>
            <div className={cn("h-full rounded-full", t.bar)} style={{ width: `${Math.max(share, value ? 2 : 0)}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-muted tabular-nums">{share}% of all cases</p>
        </div>
      )}
    </Link>
  );
}
