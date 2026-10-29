import { AlertTriangle, ArrowLeftRight, Scale, SearchCheck, CheckCircle2, CircleDot, Clock, Eye, Link2, Repeat, ShieldAlert, Unplug } from "lucide-react";
import { flagLabel, statusBucket, statusLabel, type CaseFlag, type CaseStatus } from "@/lib/schemas";
import { cn } from "@/lib/utils";

// Colour always comes with a word and an icon.

const bucketStyle = {
  pending: { cls: "bg-pending-bg text-pending", icon: Clock },
  underProcess: { cls: "bg-process-bg text-process", icon: CircleDot },
  transferred: { cls: "bg-transferred-bg text-transferred", icon: ArrowLeftRight },
  disposed: { cls: "bg-disposed-bg text-disposed", icon: CheckCircle2 },
} as const;

const pill = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap";

export function StatusBadge({ status, className }: { status: CaseStatus; className?: string }) {
  const { cls, icon: Icon } = bucketStyle[statusBucket[status]];
  return (
    <span className={cn(pill, cls, className)}>
      <Icon className="size-3" aria-hidden />
      {statusLabel[status]}
    </span>
  );
}

const flagStyle: Record<CaseFlag, { cls: string; icon: typeof Clock }> = {
  BEYOND_SLA: { cls: "bg-danger-bg text-danger", icon: AlertTriangle },
  ESCALATED: { cls: "bg-danger-bg text-danger", icon: ShieldAlert },
  LINKED: { cls: "bg-overlap-bg text-overlap", icon: Link2 },
  OBSERVER: { cls: "bg-page text-muted border border-line", icon: Eye },
  ORPHAN: { cls: "bg-danger-bg text-danger", icon: Unplug },
  PING_PONG: { cls: "bg-transferred-bg text-transferred", icon: Repeat },
  DOUBTFUL_CLOSURE: { cls: "bg-pending-bg text-pending", icon: AlertTriangle },
  CONTRADICTION: { cls: "bg-danger-bg text-danger", icon: Scale },
  CHECK_GENUINE: { cls: "bg-pending-bg text-pending", icon: SearchCheck },
};

export function FlagBadge({ flag }: { flag: string }) {
  const style = flagStyle[flag as CaseFlag];
  if (!style) return null;
  const Icon = style.icon;
  return (
    <span className={cn(pill, style.cls)}>
      <Icon className="size-3" aria-hidden />
      {flagLabel[flag as CaseFlag]}
    </span>
  );
}
