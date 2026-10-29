import { cn } from "@/lib/utils";

export type ResponsivenessInfo = {
  notices: number;
  answered: number;
  waiting: number;
  overdue: number;
  avgReplyDays: number | null;
  index: number | null;
  label: "Good" | "Fair" | "Poor" | "Not enough data";
};

const tone = { Good: "text-disposed", Fair: "text-pending", Poor: "text-danger", "Not enough data": "text-muted" };

/** "Good · 82" as words first, so the meaning never depends on colour. */
export function ResponsivenessLabel({ r }: { r: ResponsivenessInfo }) {
  return (
    <span className={cn("text-sm font-medium whitespace-nowrap", tone[r.label])}>
      {r.label}
      {r.index !== null && <span className="font-normal text-muted"> · {r.index}</span>}
    </span>
  );
}

export function ResponsivenessDetail({ r }: { r: ResponsivenessInfo }) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <ResponsivenessLabel r={r} />
        {r.index !== null && <span className="text-xs text-muted">out of 100</span>}
      </div>
      {r.index !== null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-line" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.index} aria-label={`Responsiveness ${r.index} of 100`}>
          <div className="h-full rounded-full bg-accent" style={{ width: `${r.index}%` }} />
        </div>
      )}
      <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
        <dt className="text-muted">Notices sent</dt><dd className="tabular-nums">{r.notices}</dd>
        <dt className="text-muted">Answered</dt><dd className="tabular-nums">{r.answered}</dd>
        <dt className="text-muted">Average reply time</dt><dd className="tabular-nums">{r.avgReplyDays === null ? "—" : `${r.avgReplyDays} days`}</dd>
        <dt className="text-muted">Overdue, no reply</dt><dd className={cn("tabular-nums", r.overdue > 0 && "font-medium text-danger")}>{r.overdue}</dd>
        <dt className="text-muted">Waiting, still in time</dt><dd className="tabular-nums">{r.waiting}</dd>
      </dl>
      <p className="text-xs text-muted">From CaseLink&apos;s own notices: 60% for answering, 40% for answering quickly.</p>
    </div>
  );
}
