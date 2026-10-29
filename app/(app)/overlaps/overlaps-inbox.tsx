"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, FilePlus2, GitMerge, Layers, RotateCcw, Unlink } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/cases/status-badge";
import { ConfidenceMeter } from "@/components/overlaps/confidence-meter";
import { WhyList, type Reason } from "@/components/overlaps/why-list";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/fields";
import { EmptyState } from "@/components/ui/empty-state";
import { FieldError, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import type { CaseStatus, SuggestionType } from "@/lib/schemas";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { ErrorState, SkeletonLines } from "@/components/ui/states";

type CaseSide = {
  id: string;
  caseNo: string;
  status: CaseStatus;
  rawInstitutionName: string;
  subject: string;
  receivedOn: string;
  category: string;
  outcome: string | null;
  disposedOn: string | null;
  bureau: { code: string; name: string };
  assignedTo: { name: string } | null;
  fingerprint: { issueType: string; course: string | null; amount: number | null; remedy: string | null; year: number | null } | null;
};
type Suggestion = {
  id: string;
  type: SuggestionType;
  confidence: number;
  reasons: Reason[];
  status: "PENDING" | "LINKED" | "NOT_RELATED";
  decidedAt: string | null;
  decidedBy: { name: string } | null;
  createdAt: string;
  institution: { id: string; name: string; permanentId: string; district: string | null } | null;
  caseA: CaseSide;
  caseB: CaseSide | null;
  cluster: { id: string; caseNo: string; status: CaseStatus; receivedOn: string }[] | null;
  canDecide: boolean;
};
type Inbox = { counts: Partial<Record<SuggestionType, number>>; regulatoryBureau: string; rows: Suggestion[] };

const TYPE_TITLE: Record<SuggestionType, string> = {
  OVERLAP: "Potential overlapping cases – coordination required",
  DUPLICATE: "Possible duplicate",
  BRIDGE: "Systemic issue – open a Regulation Bureau case?",
  FALSE_CLOSURE: "Doubtful closure – review needed",
};
const TYPE_ICON = { OVERLAP: GitMerge, DUPLICATE: GitMerge, BRIDGE: Layers, FALSE_CLOSURE: AlertTriangle };
const TYPE_FILTERS: { value: SuggestionType | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "OVERLAP", label: "Overlaps" },
  { value: "DUPLICATE", label: "Duplicates" },
  { value: "BRIDGE", label: "Bridge" },
  { value: "FALSE_CLOSURE", label: "False closure" },
];
const STATUS_TABS = [
  { value: "PENDING", label: "Waiting for a decision" },
  { value: "LINKED", label: "Acted on" },
  { value: "NOT_RELATED", label: "Not related" },
] as const;

export function OverlapsInbox() {
  const [status, setStatus] = useState<(typeof STATUS_TABS)[number]["value"]>("PENDING");
  const [type, setType] = useState<SuggestionType | "">("");
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["suggestions", status, type],
    queryFn: () => api<Inbox>(`/suggestions?status=${status}${type ? `&type=${type}` : ""}`),
    refetchInterval: 30_000,
  });
  const total = Object.values(data?.counts ?? {}).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <>
      <PageHeader eyebrow="Overlap engine"
        title="Overlaps"
        description="Cases that may be related, grievance clusters and doubtful closures. Officers decide; nothing happens automatically."
      />

      <div className="mb-4 flex flex-wrap gap-1 border-b border-line" role="tablist">
        {STATUS_TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={status === t.value}
            onClick={() => setStatus(t.value)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              status === t.value ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {TYPE_FILTERS.map((f) => {
          const n = f.value ? (data?.counts[f.value] ?? 0) : total;
          return (
            <button
              key={f.value}
              onClick={() => setType(f.value)}
              aria-pressed={type === f.value}
              className={cn(
                "h-8 rounded-full border px-3 text-xs",
                type === f.value ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface hover:border-accent",
              )}
            >
              {f.label} <span className="tabular-nums">({n})</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <Card key={i} className="p-5"><SkeletonLines lines={5} /></Card>
          ))}
        </div>
      ) : !data?.rows.length ? (
        <Card>
          <EmptyState icon={GitMerge} title={status === "PENDING" ? "No overlaps right now" : "Nothing here yet"}>
            {status === "PENDING" ? "New cases are checked automatically when they are saved." : "Decisions you and other officers make show here."}
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-4">
          {data.rows.map((s) => <SuggestionCard key={s.id} s={s} regulator={data.regulatoryBureau} />)}
        </div>
      )}
    </>
  );
}

type Decision = "link" | "dismiss" | "create-rb-case" | "reopen-closure";

function SuggestionCard({ s, regulator }: { s: Suggestion; regulator: string }) {
  const qc = useQueryClient();
  const [done, setDone] = useState<React.ReactNode>(null);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState("");

  const decide = useMutation({
    mutationFn: (action: Decision) =>
      api<{ aliasesSaved?: string[]; caseId?: string; caseNo?: string; linked?: number }>(`/suggestions/${s.id}/${action}`, {
        method: "POST",
        json: action === "reopen-closure" ? { reason } : {},
      }),
    onSuccess: (res, action) => {
      setAskReason(false);
      setDone(
        action === "link" ? (
          `Linked.${res.aliasesSaved?.length ? ` Spelling “${res.aliasesSaved.join("”, “")}” saved for future matches.` : ""}`
        ) : action === "create-rb-case" ? (
          <>
            Opened <Link href={`/cases/${res.caseId}`} className="underline">{res.caseNo}</Link> with {res.linked} complaints linked.
          </>
        ) : action === "reopen-closure" ? (
          "Closed case reopened and linked with the new complaint."
        ) : s.type === "FALSE_CLOSURE" ? (
          "Closure kept. The new complaint is treated as genuinely new."
        ) : (
          "Marked not related. This will not be suggested again."
        ),
      );
      setTimeout(() => {
        qc.invalidateQueries({ queryKey: ["suggestions"] });
        qc.invalidateQueries({ queryKey: ["me"] });
        qc.invalidateQueries({ queryKey: ["cases"] });
      }, 2500);
    },
  });
  const reasonError = decide.error instanceof ApiClientError ? decide.error.fields.reason : undefined;
  const Icon = TYPE_ICON[s.type];
  const loud = s.type === "OVERLAP" || s.type === "BRIDGE" || s.type === "FALSE_CLOSURE";

  const buttons: Record<SuggestionType, { secondary: string; primary: string; primaryAction: Decision; primaryIcon: typeof GitMerge }> = {
    OVERLAP: { secondary: "Not related", primary: "Link cases", primaryAction: "link", primaryIcon: GitMerge },
    DUPLICATE: { secondary: "Not related", primary: "Link cases", primaryAction: "link", primaryIcon: GitMerge },
    BRIDGE: { secondary: "Not needed", primary: `Open ${regulator} case`, primaryAction: "create-rb-case", primaryIcon: FilePlus2 },
    FALSE_CLOSURE: { secondary: "Genuinely new", primary: "Reopen closed case", primaryAction: "reopen-closure", primaryIcon: RotateCcw },
  };
  const b = buttons[s.type];
  const PrimaryIcon = b.primaryIcon;

  return (
    <Card className={cn("overflow-hidden", loud && s.status === "PENDING" && "border-overlap/40")}>
      <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4", loud ? "border-overlap/20 bg-overlap-bg" : "border-line bg-page")}>
        <div>
          <p className={cn("flex items-center gap-2 font-semibold", loud && "text-overlap")}>
            <Icon className="size-4" aria-hidden /> {TYPE_TITLE[s.type]}
          </p>
          {s.institution && (
            <p className="mt-0.5 text-sm">
              <Link href={`/institutions/${s.institution.id}`} className="text-accent hover:underline">{s.institution.name}</Link>
              <span className="text-muted"> · {s.institution.permanentId}</span>
            </p>
          )}
        </div>
        <ConfidenceMeter value={s.confidence} className="w-40" />
      </div>

      {s.type === "BRIDGE" ? (
        <div className="px-5 py-4">
          <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">Complaints in this cluster</p>
          {s.cluster?.length ? (
            <ul className="flex flex-wrap gap-2">
              {s.cluster.map((c) => (
                <li key={c.id}>
                  <Link href={`/cases/${c.id}`} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs hover:border-accent">
                    <span className="font-medium">{c.caseNo}</span>
                    <span className="text-muted">{formatDate(c.receivedOn)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              Latest complaint: <Link href={`/cases/${s.caseA.id}`} className="text-accent hover:underline">{s.caseA.caseNo}</Link>
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-px bg-line md:grid-cols-2">
          <CaseColumn c={s.caseA} label={s.type === "FALSE_CLOSURE" ? "New complaint" : "New case"} />
          {s.caseB ? (
            <CaseColumn c={s.caseB} label={s.type === "FALSE_CLOSURE" ? "Disposed case" : "Existing case"} />
          ) : (
            <div className="bg-surface p-5 text-sm text-muted">No second case.</div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line px-5 py-4">
        <WhyList reasons={s.reasons} className="min-w-0 flex-1" />
        {s.status === "PENDING" ? (
          done ? (
            <p className="flex max-w-sm items-center gap-1.5 text-sm font-medium text-disposed">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden /> <span>{done}</span>
            </p>
          ) : s.canDecide ? (
            <div className="flex flex-col items-end gap-1">
              <div className="flex gap-2">
                <Button onClick={() => decide.mutate("dismiss")} disabled={decide.isPending}>
                  <Unlink className="size-4" aria-hidden /> {b.secondary}
                </Button>
                <Button
                  variant="primary"
                  onClick={() => (b.primaryAction === "reopen-closure" ? setAskReason(true) : decide.mutate(b.primaryAction))}
                  disabled={decide.isPending}
                >
                  <PrimaryIcon className="size-4" aria-hidden /> {decide.isPending ? "Working…" : b.primary}
                </Button>
              </div>
              {!askReason && <FieldError>{decide.error?.message}</FieldError>}
            </div>
          ) : (
            <p className="max-w-56 text-right text-xs text-muted">
              {s.type === "BRIDGE"
                ? `Only ${regulator} officers or senior management can open the systemic case.`
                : s.type === "FALSE_CLOSURE"
                  ? "Only the bureau that disposed the case or senior management can review it."
                  : "Only the bureaus involved or senior management can decide."}
            </p>
          )
        ) : (
          <p className="text-xs text-muted">
            {s.status === "LINKED" ? "Acted on" : "Marked not related"} by {s.decidedBy?.name} · {s.decidedAt && formatDateTime(s.decidedAt)}
          </p>
        )}
      </div>

      {askReason && s.caseB && (
        <Dialog
          open
          onClose={() => setAskReason(false)}
          title={`Reopen ${s.caseB.caseNo}?`}
          description="The closed case goes back to “Reopened” and is linked with the new complaint. The earlier outcome stays in the history."
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              decide.mutate("reopen-closure");
            }}
          >
            <div>
              <Label htmlFor={`reason-${s.id}`}>Reason for reopening</Label>
              <Textarea id={`reason-${s.id}`} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} invalid={Boolean(reasonError)} required />
              <FieldError>{reasonError ?? (decide.error && !reasonError ? decide.error.message : undefined)}</FieldError>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAskReason(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={decide.isPending}>Reopen case</Button>
            </div>
          </form>
        </Dialog>
      )}
    </Card>
  );
}

function CaseColumn({ c, label }: { c: CaseSide; label: string }) {
  const f = c.fingerprint;
  return (
    <div className="bg-surface p-5">
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <Link href={`/cases/${c.id}`} className="font-semibold text-accent hover:underline">{c.caseNo}</Link>
        <StatusBadge status={c.status} />
      </div>
      <p className="mt-1 text-sm">{c.subject}</p>
      <dl className="mt-3 grid grid-cols-[96px_1fr] gap-y-1 text-sm">
        <dt className="text-muted">Bureau</dt><dd>{c.bureau.name}</dd>
        <dt className="text-muted">Written as</dt><dd>“{c.rawInstitutionName}”</dd>
        <dt className="text-muted">Received</dt><dd>{formatDate(c.receivedOn)}</dd>
        {c.disposedOn && (<><dt className="text-muted">Disposed</dt><dd>{formatDate(c.disposedOn)}</dd></>)}
        {c.outcome && (<><dt className="text-muted">Outcome</dt><dd>{c.outcome}</dd></>)}
        <dt className="text-muted">Officer</dt><dd>{c.assignedTo?.name ?? "Not assigned"}</dd>
        <dt className="text-muted">Fingerprint</dt>
        <dd className="capitalize">
          {f ? [f.issueType, f.course, f.amount ? `₹${f.amount.toLocaleString("en-IN")}` : null, f.remedy].filter(Boolean).join(" · ") : "—"}
        </dd>
      </dl>
    </div>
  );
}
