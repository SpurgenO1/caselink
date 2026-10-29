import Link from "next/link";
import { CheckCircle2, CircleDot, Clock, ArrowLeftRight } from "lucide-react";
import { FlagBadge } from "@/components/cases/status-badge";
import { statusBucket, statusLabel, type CaseStatus } from "@/lib/schemas";
import { cn, formatDate } from "@/lib/utils";

const stampTone = {
  pending: { cls: "text-pending", icon: Clock },
  underProcess: { cls: "text-process", icon: CircleDot },
  transferred: { cls: "text-transferred", icon: ArrowLeftRight },
  disposed: { cls: "text-disposed", icon: CheckCircle2 },
};

/** The status as an ink stamp on the file cover. The word is always there; colour only adds to it. */
export function StatusStamp({ status, className }: { status: CaseStatus; className?: string }) {
  const t = stampTone[statusBucket[status]];
  const Icon = t.icon;
  return (
    <span className={cn("stamp", t.cls, className)} aria-label={`Status: ${statusLabel[status]}`}>
      <Icon className="size-3.5" aria-hidden />
      {statusLabel[status]}
    </span>
  );
}

type Cover = {
  caseNo: string;
  subject: string;
  status: CaseStatus;
  flags: string[];
  receivedOn: string;
  source: string;
  category: string;
  slaDueOn: string | null;
  ageDays: number;
  rawInstitutionName: string;
  bureau: { name: string; code: string };
  assignedTo: { name: string } | null;
  institution: { id: string; name: string; permanentId: string; district: string | null } | null;
};

/** Case header styled as an official file cover: file number band, subject, stamp and key facts. */
export function FileCover({ c }: { c: Cover }) {
  const facts: [string, React.ReactNode][] = [
    ["Received", formatDate(c.receivedOn)],
    ["Source", c.source],
    ["Category", c.category],
    ["Officer", c.assignedTo?.name ?? <span className="text-muted">Not assigned</span>],
    ["SLA date", c.slaDueOn ? formatDate(c.slaDueOn) : "—"],
    ["Age", `${c.ageDays} day${c.ageDays === 1 ? "" : "s"}`],
  ];
  return (
    <header className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="guilloche flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-white">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-saffron uppercase">Case file · {c.bureau.name}</p>
          <h1 className="mt-1 font-mono text-2xl font-semibold tracking-wide">{c.caseNo}</h1>
        </div>
        {c.flags.length > 0 && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {c.flags.map((f) => <FlagBadge key={f} flag={f} />)}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-6 px-6 pt-5">
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-snug font-semibold">{c.subject}</p>
          <p className="mt-1 text-sm text-muted">
            {c.institution ? (
              <>
                <Link href={`/institutions/${c.institution.id}`} className="font-medium text-accent hover:underline">
                  {c.institution.name}
                </Link>
                {c.institution.district && <> · {c.institution.district}</>}
                {" · "}
                <span className="font-mono text-xs">{c.institution.permanentId}</span>
              </>
            ) : (
              <span>{c.rawInstitutionName} (not linked to an institution on record)</span>
            )}
          </p>
        </div>
        <StatusStamp status={c.status} className="mt-1 mr-2 text-[13px]" />
      </div>

      <dl className="mt-5 grid grid-cols-2 border-t border-dashed border-line sm:grid-cols-3 lg:grid-cols-6">
        {facts.map(([k, v]) => (
          <div key={k} className="border-r border-b border-dashed border-line px-6 py-3 last:border-r-0 lg:border-b-0">
            <dt className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{k}</dt>
            <dd className="mt-0.5 text-sm font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}
