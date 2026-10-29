import { ChevronsUp, ChevronUp, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export type PriorityInfo = { score: number; level: "High" | "Medium" | "Normal"; reasons: string[] } | null;

const style = {
  High: { cls: "bg-danger-bg text-danger", icon: ChevronsUp },
  Medium: { cls: "bg-pending-bg text-pending", icon: ChevronUp },
  Normal: { cls: "bg-page text-muted", icon: Minus },
};

/** Priority as a word and an icon; the reasons are in the tooltip and on the case page. */
export function PriorityBadge({ priority }: { priority: PriorityInfo }) {
  if (!priority) return <span className="text-xs text-muted">—</span>;
  const s = style[priority.level];
  const Icon = s.icon;
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", s.cls)}
      title={priority.reasons.length ? priority.reasons.join(" · ") : "No priority reasons"}
    >
      <Icon className="size-3" aria-hidden />
      {priority.level === "Normal" ? "Normal priority" : `${priority.level} priority`}
    </span>
  );
}
