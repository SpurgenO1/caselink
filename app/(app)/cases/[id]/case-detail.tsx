"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Clock, Download, FileText, GitMerge, Upload } from "lucide-react";
import { CaseActions } from "@/components/cases/case-actions";
import { CaseTimeline, type CaseEvent } from "@/components/cases/case-timeline";
import { LifecycleStepper } from "@/components/cases/lifecycle-stepper";
import { NextActionCard } from "@/components/cases/next-action-card";
import { FlagBadge, StatusBadge } from "@/components/cases/status-badge";
import { PriorityBadge, type PriorityInfo } from "@/components/cases/priority-badge";
import { VerificationBanner, type Verification } from "@/components/cases/verification-banner";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/input";
import { useMe } from "@/components/layout/use-me";
import { api } from "@/lib/api-client";
import type { NextAction } from "@/lib/engines/sla/next-action";
import { outcomeTypeLabel, type CaseAction, type CaseStatus, type OutcomeType, type SuggestionType } from "@/lib/schemas";
import { ConfidenceMeter } from "@/components/overlaps/confidence-meter";
import { WhyList, type Reason } from "@/components/overlaps/why-list";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { ErrorState, PageSkeleton, SkeletonLines } from "@/components/ui/states";

type Detail = {
  id: string;
  caseNo: string;
  rawInstitutionName: string;
  receivedOn: string;
  source: string;
  category: string;
  subject: string;
  description: string;
  status: CaseStatus;
  flags: string[];
  slaDueOn: string | null;
  expectedDisposalOn: string | null;
  disposedOn: string | null;
  outcome: string | null;
  outcomeType: OutcomeType | null;
  lastActionAt: string | null;
  lastActionText: string | null;
  ageDays: number;
  bureauId: string;
  institution: {
    id: string; name: string; permanentId: string; district: string | null; state: string | null;
    pincode: string | null; regionId: string | null; region: { code: string; name: string } | null;
  } | null;
  bureau: { id: string; code: string; name: string };
  assignedTo: { id: string; name: string } | null;
  fingerprint: { issueType: string; year: number | null; course: string | null; amount: number | null; remedy: string | null } | null;
  documents: { id: string; name: string; sha256: string; createdAt: string; uploadedBy: { name: string } }[];
  transfers: {
    id: string; reason: string; sentAt: string; acceptedAt: string | null;
    fromBureau: { code: string; name: string }; toBureau: { code: string; name: string }; acceptedBy: { name: string } | null;
  }[];
  group: {
    id: string;
    leadConfirmedById: string | null;
    leadBureau: { id: string; code: string; name: string } | null;
    cases: { id: string; caseNo: string; status: CaseStatus; bureau: { code: string; name: string } }[];
  } | null;
  nextAction: NextAction;
  allowedActions: CaseAction[];
  pendingAck: { id: string; action: string; createdAt: string } | null;
  priority: PriorityInfo;
  verification: Verification;
  institutionMatch: { method: string; confidence: number | null; level: "High" | "Medium" | null; reasons: Reason[] } | null;
  pendingSuggestions: { id: string; type: SuggestionType; confidence: number; other: { id: string; caseNo: string; bureau: { name: string } } | null }[];
};

const TABS = ["Timeline", "Documents", "Fingerprint", "Transfers"] as const;

export function CaseDetail({ id }: { id: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Timeline");
  const { data: c, error, isLoading, refetch } = useQuery({ queryKey: ["case", id], queryFn: () => api<Detail>(`/cases/${id}`) });
  const events = useQuery({ queryKey: ["case-events", id], queryFn: () => api<CaseEvent[]>(`/cases/${id}/events`) });

  if (isLoading) return <PageSkeleton />;
  if (error || !c) return <ErrorState message={error?.message ?? "Case not found."} onRetry={() => refetch()} />;

  const canWork = c.allowedActions.includes("NOTE");

  return (
    <>
      <Link href="/cases" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> All cases
      </Link>

      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">{c.caseNo}</h1>
          <StatusBadge status={c.status} />
          {c.flags.map((f) => <FlagBadge key={f} flag={f} />)}
        </div>
        <p className="mt-1 text-base">{c.subject}</p>
        <p className="mt-1 text-sm text-muted">
          {c.institution ? (
            <Link href={`/institutions/${c.institution.id}`} className="font-medium text-accent hover:underline">
              {c.institution.name}
            </Link>
          ) : (
            <span>{c.rawInstitutionName} (not linked to an institution on record)</span>
          )}
          {" · "}
          {c.bureau.name}
          {" · "}
          {c.assignedTo ? `Officer: ${c.assignedTo.name}` : "No officer assigned"}
        </p>
      </header>

      <VerificationBanner caseId={c.id} caseNo={c.caseNo} verification={c.verification} canVerify={canWork} />
      {c.pendingSuggestions.length > 0 && <OverlapBanner suggestions={c.pendingSuggestions} />}
      {c.pendingAck && (
        <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-pending/30 bg-pending-bg p-4" role="status">
          <p className="flex items-center gap-2 text-sm">
            <Clock className="size-4 text-pending" aria-hidden />
            <span>
              <span className="font-semibold text-pending">
                {c.pendingAck.action === "DISPOSE" ? "Disposal" : "Transfer"} held for acknowledgement.
              </span>{" "}
              {c.group?.leadBureau?.name} leads the linked cases and must acknowledge it first (asked {formatDateTime(c.pendingAck.createdAt)}).
            </span>
          </p>
          {c.group && (
            <Link href={`/coordination/${c.group.id}`} className="text-sm font-medium text-pending underline underline-offset-2">
              Open coordination group
            </Link>
          )}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardBody className="space-y-5 py-5">
              <LifecycleStepper status={c.status} />
              <div className="border-t border-line pt-4">
                <CaseActions
                  caseId={c.id}
                  caseNo={c.caseNo}
                  bureauId={c.bureau.id}
                  bureauName={c.bureau.name}
                  regionId={c.institution?.regionId ?? null}
                  allowed={c.allowedActions}
                />
              </div>
            </CardBody>
          </Card>

          <Card>
            <div className="flex gap-1 border-b border-line px-4" role="tablist">
              {TABS.map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn(
                    "-mb-px border-b-2 px-3 py-3 text-sm",
                    tab === t ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-ink",
                  )}
                >
                  {t}
                  {t === "Documents" && c.documents.length > 0 && ` (${c.documents.length})`}
                  {t === "Transfers" && c.transfers.length > 0 && ` (${c.transfers.length})`}
                </button>
              ))}
            </div>
            <CardBody className="py-6">
              {tab === "Timeline" &&
                (events.error ? <ErrorState onRetry={() => events.refetch()} /> : events.data ? <CaseTimeline events={events.data} /> : <SkeletonLines lines={6} />)}
              {tab === "Documents" && <Documents c={c} canUpload={canWork} />}
              {tab === "Fingerprint" && <Fingerprint c={c} />}
              {tab === "Transfers" && <Transfers c={c} />}
            </CardBody>
          </Card>

          <Card>
            <CardHeader><CardTitle>Complaint</CardTitle></CardHeader>
            <CardBody>
              <p className="text-xs text-muted">Institution as written: {c.rawInstitutionName}</p>
              <p className="mt-3 whitespace-pre-wrap">{c.description}</p>
              {c.outcome && (
                <div className="mt-4 rounded-lg bg-disposed-bg p-3 text-sm text-disposed">
                  <span className="font-semibold">Outcome{c.outcomeType ? ` (${outcomeTypeLabel[c.outcomeType].toLowerCase()})` : ""}:</span> {c.outcome}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-6">
          <NextActionCard next={c.nextAction} />

          {c.priority && (
            <Card>
              <CardHeader className="flex items-center justify-between">
                <CardTitle>Priority</CardTitle>
                <PriorityBadge priority={c.priority} />
              </CardHeader>
              <CardBody>
                {c.priority.reasons.length ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {c.priority.reasons.map((r) => <li key={r}>{r}</li>)}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">Nothing makes this case more urgent than usual.</p>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle>Details</CardTitle></CardHeader>
            <CardBody>
              <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-sm">
                <dt className="text-muted">Received</dt><dd>{formatDate(c.receivedOn)}</dd>
                <dt className="text-muted">Source</dt><dd>{c.source}</dd>
                <dt className="text-muted">Category</dt><dd>{c.category}</dd>
                <dt className="text-muted">Region</dt><dd>{c.institution?.region?.name ?? "Unknown"}</dd>
                <dt className="text-muted">Age</dt><dd>{c.ageDays} days</dd>
                <dt className="text-muted">SLA date</dt><dd>{c.slaDueOn ? formatDate(c.slaDueOn) : "Not set"}</dd>
                <dt className="text-muted">Expected disposal</dt><dd>{c.expectedDisposalOn ? formatDate(c.expectedDisposalOn) : "Not set"}</dd>
                {c.disposedOn && (<><dt className="text-muted">Disposed</dt><dd>{formatDate(c.disposedOn)}</dd></>)}
                {c.verification?.status === "VERIFIED" && (
                  <>
                    <dt className="text-muted">Verified</dt>
                    <dd>{c.verification.by}{c.verification.remarks && <span className="block text-xs text-muted">{c.verification.remarks}</span>}</dd>
                  </>
                )}
                <dt className="text-muted">Last action</dt>
                <dd>{c.lastActionText}{c.lastActionAt && <span className="block text-xs text-muted">{formatDateTime(c.lastActionAt)}</span>}</dd>
              </dl>
            </CardBody>
          </Card>

          {c.institution && (
            <Card>
              <CardHeader><CardTitle>Institution match</CardTitle></CardHeader>
              <CardBody className="space-y-3 text-sm">
                <p>
                  Written as “{c.rawInstitutionName}”, confirmed by the registering officer as{" "}
                  <span className="font-medium">{c.institution.name}</span>.
                </p>
                {c.institutionMatch?.confidence != null ? (
                  <>
                    <ConfidenceMeter value={c.institutionMatch.confidence} level={c.institutionMatch.level} />
                    <WhyList reasons={c.institutionMatch.reasons} title={null} />
                  </>
                ) : (
                  <p className="text-muted">Linked to the institution record when the case was registered.</p>
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle>Linked cases</CardTitle></CardHeader>
            <CardBody>
              {c.group && c.group.cases.length > 0 ? (
                <ul className="space-y-2 text-sm">
                  {c.group.cases.map((g) => (
                    <li key={g.id} className="flex items-center justify-between gap-2">
                      <Link href={`/cases/${g.id}`} className="font-medium text-accent hover:underline">{g.caseNo}</Link>
                      <span className="flex items-center gap-1">
                        <span className="text-xs text-muted">{g.bureau.code === c.group?.leadBureau?.code ? "Lead" : "Observer"}</span>
                        <StatusBadge status={g.status} />
                      </span>
                    </li>
                  ))}
                  <li className="border-t border-line pt-3 text-xs text-muted">
                    {c.group.leadBureau
                      ? `Lead bureau: ${c.group.leadBureau.name}${c.group.leadConfirmedById ? "" : " (proposed, awaiting confirmation)"}. This case is ${
                          c.group.leadBureau.id === c.bureau.id ? "the lead" : "an observer"
                        }.`
                      : "No lead bureau yet."}
                  </li>
                  <li>
                    <Link href={`/coordination/${c.group.id}`} className="text-sm font-medium text-accent hover:underline">
                      Open coordination group
                    </Link>
                  </li>
                </ul>
              ) : (
                <p className="flex gap-2 text-sm text-muted">
                  <GitMerge className="mt-0.5 size-4 shrink-0" aria-hidden />
                  Not linked to any other case. New cases are checked for overlaps automatically.
                </p>
              )}
            </CardBody>
          </Card>
        </aside>
      </div>
    </>
  );
}

function Documents({ c, canUpload }: { c: Detail; canUpload: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return api(`/cases/${c.id}/documents`, { method: "POST", body });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["case", c.id] });
      qc.invalidateQueries({ queryKey: ["case-events", c.id] });
    },
  });

  return (
    <div>
      {canUpload && (
        <div className="mb-4">
          <input
            ref={input}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload.mutate(file);
              e.target.value = "";
            }}
          />
          <Button onClick={() => input.current?.click()} disabled={upload.isPending}>
            <Upload className="size-4" aria-hidden /> {upload.isPending ? "Uploading…" : "Upload document"}
          </Button>
          <FieldError>{upload.error?.message}</FieldError>
        </div>
      )}
      {c.documents.length === 0 ? (
        <p className="text-sm text-muted">No documents yet.{canUpload && " Upload notices, replies or evidence here (up to 10 MB each)."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {c.documents.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-3">
              <FileText className="size-4 text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.name}</p>
                <p className="text-xs text-muted">
                  {d.uploadedBy.name} · {formatDateTime(d.createdAt)} · SHA-256 {d.sha256.slice(0, 12)}…
                </p>
              </div>
              <a href={`/api/v1/cases/${c.id}/documents/${d.id}`} className="rounded p-2 text-muted hover:bg-page hover:text-ink" aria-label={`Download ${d.name}`}>
                <Download className="size-4" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Fingerprint({ c }: { c: Detail }) {
  const f = c.fingerprint;
  if (!f) return <p className="text-sm text-muted">No fingerprint recorded.</p>;
  const rows: [string, string | number | null][] = [
    ["Institution", c.institution?.name ?? null],
    ["Issue type", f.issueType],
    ["Year", f.year],
    ["Course", f.course],
    ["Amount", f.amount ? `₹${f.amount.toLocaleString("en-IN")}` : null],
    ["Remedy sought", f.remedy],
  ];
  return (
    <>
      <p className="mb-4 text-sm text-muted">The complaint reduced to the fields used to find duplicates and overlaps.</p>
      <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="capitalize">{v ?? <span className="text-muted normal-case">Not found</span>}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Transfers({ c }: { c: Detail }) {
  const { data: me } = useMe();
  if (c.transfers.length === 0) return <p className="text-sm text-muted">This case has not been transferred.</p>;
  const path = [c.transfers[0].fromBureau.code, ...c.transfers.map((t) => t.toBureau.code)];
  const today = me?.clock.now ?? c.transfers.at(-1)!.sentAt;
  const transitDays = c.transfers.reduce(
    (sum, t) => sum + Math.max(0, Math.floor((new Date(t.acceptedAt ?? today).getTime() - new Date(t.sentAt).getTime()) / 86_400_000)),
    0,
  );
  const returned = path.some((b, i) => path.indexOf(b) < i - 1);
  return (
    <>
    <div className={cn("mb-4 rounded-lg p-3 text-sm", returned ? "bg-transferred-bg text-transferred" : "bg-page")}>
      <p className="font-medium">Path: {path.join(" → ")}</p>
      <p className="text-xs">
        {transitDays} day{transitDays === 1 ? "" : "s"} in transit
        {returned && " · came back to a bureau it had already left (ping-pong)"}
      </p>
    </div>
    <ol className="space-y-4">
      {c.transfers.map((t) => (
        <li key={t.id} className="rounded-lg border border-line p-4">
          <p className="flex items-center gap-2 font-medium">
            <span title={t.fromBureau.name}>{t.fromBureau.code}</span>
            <ArrowRight className="size-4 text-muted" aria-hidden />
            <span title={t.toBureau.name}>{t.toBureau.code}</span>
          </p>
          <p className="mt-1 text-sm">{t.reason}</p>
          <p className="mt-2 text-xs text-muted">
            Sent {formatDateTime(t.sentAt)} ·{" "}
            {t.acceptedAt ? `Accepted ${formatDateTime(t.acceptedAt)} by ${t.acceptedBy?.name}` : <span className="font-medium text-danger">Not yet accepted</span>}
          </p>
        </li>
      ))}
    </ol>
    </>
  );
}

function OverlapBanner({ suggestions }: { suggestions: Detail["pendingSuggestions"] }) {
  const overlaps = suggestions.filter((s) => s.type === "OVERLAP");
  const doubtful = suggestions.some((s) => s.type === "FALSE_CLOSURE");
  const title = overlaps.length > 0
    ? "Potential Overlapping Cases – Coordination Required"
    : doubtful ? "Doubtful closure – review needed" : "Possible duplicate";
  const verb = { OVERLAP: "May overlap with", DUPLICATE: "May duplicate", FALSE_CLOSURE: "Re-complaint linked to", BRIDGE: "Part of a cluster with" } as const;
  return (
    <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-card border border-overlap/30 bg-overlap-bg p-4" role="status">
      <div>
        <p className="flex items-center gap-2 font-semibold text-overlap">
          <GitMerge className="size-4" aria-hidden /> {title}
        </p>
        <ul className="mt-1 text-sm">
          {suggestions.map((s) => (
            <li key={s.id}>
              {verb[s.type]}{" "}
              {s.other ? (
                <Link href={`/cases/${s.other.id}`} className="font-medium text-accent hover:underline">{s.other.caseNo}</Link>
              ) : "another case"}
              {s.other && <span className="text-muted"> ({s.other.bureau.name})</span>} · {s.confidence}% confidence
            </li>
          ))}
        </ul>
      </div>
      <Link href="/overlaps" className="text-sm font-medium text-overlap underline underline-offset-2">
        Review in the overlaps inbox
      </Link>
    </section>
  );
}
