import { ArrowLeftRight, Check, RotateCcw } from "lucide-react";
import { stepperSteps, type CaseStatus } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/** Received → Assigned → Under process → Awaiting reply → Disposed, with transit and reopen shown in words. */
export function LifecycleStepper({ status }: { status: CaseStatus }) {
  const position: Record<CaseStatus, number> = {
    RECEIVED: 0,
    ASSIGNED: 1,
    TRANSFERRED: 1,
    UNDER_PROCESS: 2,
    REOPENED: 2,
    AWAITING_REPLY: 3,
    DISPOSED: 4,
  };
  const current = position[status];

  return (
    <div>
      <ol className="flex items-center" aria-label="Case progress">
        {stepperSteps.map((step, i) => {
          const done = i < current || status === "DISPOSED";
          const here = i === current && status !== "DISPOSED";
          return (
            <li key={step.status} className="flex flex-1 items-center last:flex-none" aria-current={here ? "step" : undefined}>
              <div className="flex flex-col items-center gap-1.5">
                <span
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full border-2 text-xs font-semibold",
                    done && "border-accent bg-accent text-white",
                    here && "border-accent bg-accent-soft text-accent",
                    !done && !here && "border-line bg-surface text-muted",
                  )}
                >
                  {done ? <Check className="size-3.5" aria-hidden /> : i + 1}
                </span>
                <span className={cn("text-xs whitespace-nowrap", here ? "font-semibold text-ink" : "text-muted")}>{step.label}</span>
              </div>
              {i < stepperSteps.length - 1 && (
                <span className={cn("mx-2 mb-5 h-0.5 flex-1", i < current || status === "DISPOSED" ? "bg-accent" : "bg-line")} />
              )}
            </li>
          );
        })}
      </ol>
      {status === "TRANSFERRED" && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-transferred">
          <ArrowLeftRight className="size-3.5" aria-hidden /> In transit to another bureau, waiting to be accepted.
        </p>
      )}
      {status === "REOPENED" && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-process">
          <RotateCcw className="size-3.5" aria-hidden /> Reopened after an earlier disposal.
        </p>
      )}
    </div>
  );
}
