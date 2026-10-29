import { AlertTriangle, ArrowRight, CheckCircle2, Clock } from "lucide-react";
import type { NextAction } from "@/lib/engines/sla/next-action";
import { cn } from "@/lib/utils";

const tone = {
  normal: { box: "border-accent/30 bg-accent-soft", text: "text-accent", icon: ArrowRight },
  warning: { box: "border-pending/30 bg-pending-bg", text: "text-pending", icon: Clock },
  danger: { box: "border-danger/30 bg-danger-bg", text: "text-danger", icon: AlertTriangle },
  done: { box: "border-line bg-page", text: "text-disposed", icon: CheckCircle2 },
};

/** Why the case is pending, who must act, and what happens next. */
export function NextActionCard({ next }: { next: NextAction }) {
  const t = tone[next.tone];
  const Icon = t.icon;
  return (
    <section className={cn("rounded-card border p-5", t.box)} aria-label="Next action">
      <p className={cn("flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase", t.text)}>
        <Icon className="size-3.5" aria-hidden /> Next action
      </p>
      <p className="mt-2 text-lg font-semibold">{next.action}</p>
      <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-[110px_1fr]">
        <dt className="text-muted">Who must act</dt>
        <dd className="font-medium">{next.who}</dd>
        <dt className="text-muted">Why</dt>
        <dd>{next.reason}</dd>
      </dl>
    </section>
  );
}
