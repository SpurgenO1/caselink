import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export type Reason = { signal: string; detail: string };

/** "Why we think so": the matching signals, always visible on the card (design principle 3). */
export function WhyList({ reasons, title = "Why we think so", className }: { reasons: Reason[]; title?: string | null; className?: string }) {
  return (
    <div className={className}>
      {title && <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{title}</p>}
      <ul className="space-y-1 text-sm">
        {reasons.map((r, i) => {
          // "Different issues" and "written differently" are context, not supporting evidence.
          const neutral = r.detail.startsWith("Different") || r.signal === "spelling";
          const Icon = neutral ? Minus : Check;
          return (
            <li key={i} className="flex gap-2">
              <Icon className={cn("mt-0.5 size-4 shrink-0", neutral ? "text-muted" : "text-disposed")} aria-hidden />
              <span className={cn(neutral && "text-muted")}>{r.detail}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
