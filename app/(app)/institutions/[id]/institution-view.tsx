"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, History, Link2, Mail, MapPin, Network, Phone, Users } from "lucide-react";
import { ResponsivenessDetail, type ResponsivenessInfo } from "@/components/institutions/responsiveness";
import { Seal } from "@/components/brand/seal";
import { useMe } from "@/components/layout/use-me";
import { bureauColor } from "@/components/dashboard/chart-colors";
import { FlagBadge, StatusBadge } from "@/components/cases/status-badge";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api-client";
import { statusLabel, type CaseStatus } from "@/lib/schemas";
import { cn, formatDate, formatDateTime, isoDateIST } from "@/lib/utils";
import { ErrorState, retryUnlessMissing, PageSkeleton, SkeletonLines } from "@/components/ui/states";

type Bureau = { id: string; code: string; name: string };
type Institution = {
  id: string; name: string; permanentId: string; address: string | null; district: string | null; state: string | null;
  pincode: string | null; emailDomain: string | null; phone: string | null;
  region: { code: string; name: string } | null;
  trust: { id: string; name: string; institutions: { id: string; name: string }[] } | null;
  aliases: { id: string; alias: string; createdAt: string; confirmedBy: { name: string } | null }[];
  bureaus: Bureau[];
  perBureau: (Bureau & { open: number; total: number })[];
  cases: {
    id: string; caseNo: string; status: CaseStatus; subject: string; category: string; receivedOn: string; disposedOn: string | null;
    flags: string[]; beyondSla: boolean; rawInstitutionName: string; bureau: Bureau; assignedTo: { name: string } | null;
  }[];
  groups: { id: string; leadBureau: { name: string } | null; _count: { cases: number } }[];
  firstCaseOn: string | null;
  responsiveness: ResponsivenessInfo;
  trustNetwork: {
    name: string;
    openTotal: number;
    institutions: { id: string; name: string; district: string | null; current: boolean; open: number; issues: Record<string, number> }[];
    patterns: { issue: string; institutions: string[] }[];
  } | null;
};
type TimelineEvent = {
  id: string; type: string; at: string; remarks: string | null; fromStatus: CaseStatus | null; toStatus: CaseStatus | null;
  case: { id: string; caseNo: string }; bureau: { code: string; name: string } | null; actor: { name: string } | null;
};
type Replay = {
  date: string;
  cases: { id: string; caseNo: string; subject: string; status: CaseStatus; open: boolean; linked: boolean; bureau: Bureau }[];
  perBureau: (Bureau & { open: number; disposed: number })[];
};

const EVENT_LABEL: Record<string, string> = {
  CREATED: "Registered", ASSIGNED: "Assigned", STARTED: "Review started", NOTICE_SENT: "Notice sent", REPLY_RECEIVED: "Reply received",
  REMARK: "Remark", TRANSFERRED: "Transferred", TRANSFER_ACCEPTED: "Transfer accepted", DISPOSED: "Disposed", REOPENED: "Reopened",
  DOCUMENT_UPLOADED: "Document uploaded", STATUS_CHANGED: "Status changed", LINKED: "Linked", NOT_RELATED: "Marked not related",
  ACK_REQUESTED: "Final action held", ACK_APPROVED: "Acknowledged", ACK_OVERRIDDEN: "Acknowledged (override)", ACK_REJECTED: "Not agreed",
  CLOSURE_DOUBTFUL: "Closure doubtful", BRIDGE_SUGGESTED: "Systemic case suggested", SUGGESTIONS_RAISED: "Possible overlap found",
};

const STEP_LABEL: Partial<Record<CaseStatus, string>> = {
  ASSIGNED: "Assigned",
  UNDER_PROCESS: "Review started",
  AWAITING_REPLY: "Notice sent",
  DISPOSED: "Disposed",
};

const DAY = 86_400_000;

export function InstitutionView({ id }: { id: string }) {
  const { data: me } = useMe();
  const inst = useQuery({ queryKey: ["institution", id], queryFn: () => api<Institution>(`/institutions/${id}`) });
  const timeline = useQuery({ queryKey: ["institution", id, "timeline"], queryFn: () => api<TimelineEvent[]>(`/institutions/${id}/timeline`) });

  if (inst.isLoading) return <PageSkeleton />;
  if (inst.error || !inst.data) return <ErrorState message={inst.error?.message ?? "Institution not found."} onRetry={retryUnlessMissing(inst.error, inst.refetch)} />;
  const i = inst.data;
  const codes = i.bureaus.map((b) => b.code);
  const color = (code: string) => bureauColor(code, codes);
  const group = i.groups[0];

  return (
    <>
      <Link href="/institutions" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> All institutions
      </Link>

      <header className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="guilloche relative flex flex-wrap items-end justify-between gap-4 px-6 py-5 text-white">
          <div className="relative z-10">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-saffron uppercase">Institution 360 · {i.region?.name}</p>
            <h1 className="mt-1.5 text-[26px] leading-tight font-semibold">{i.name}</h1>
            <p className="mt-1 text-sm text-navy-ink/85">
              Permanent ID <span className="font-mono font-medium text-white">{i.permanentId}</span>
              {i.trust && <> · run by {i.trust.name}</>}
            </p>
          </div>
          {group && (
            <Link
              href={`/coordination/${group.id}`}
              className="relative z-10 inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-navy shadow-sm transition hover:bg-accent-soft"
            >
              <Users className="size-4" aria-hidden /> Open linked group ({group._count.cases} cases)
            </Link>
          )}
          <Seal className="pointer-events-none absolute -top-12 right-40 size-48 text-white/[0.05]" title="" />
        </div>
        <p className="flex flex-wrap gap-x-6 gap-y-1 px-6 py-3 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5" aria-hidden /> {i.address}, {i.district}, {i.state} {i.pincode}</span>
          {i.emailDomain && <span className="inline-flex items-center gap-1.5"><Mail className="size-3.5" aria-hidden /> {i.emailDomain}</span>}
          {i.phone && <span className="inline-flex items-center gap-1.5"><Phone className="size-3.5" aria-hidden /> {i.phone}</span>}
        </p>
      </header>

      <section className="mb-6 grid gap-3 sm:grid-cols-3" aria-label="Cases per bureau">
        {i.perBureau.map((b) => (
          <Link key={b.id} href={`/cases?q=${encodeURIComponent(i.permanentId)}&bureau=${b.id}`} className="rounded-card border border-line bg-surface p-4 shadow-card transition hover:-translate-y-px hover:border-accent/40 hover:shadow-lift">
            <p className="flex items-center gap-2 text-sm font-medium">
              <span className="size-2.5 rounded-full" style={{ background: color(b.code) }} aria-hidden /> {b.name}
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{b.open} <span className="text-sm font-normal text-muted">open</span></p>
            <p className="text-xs text-muted">{b.total} case{b.total === 1 ? "" : "s"} in all</p>
          </Link>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          {i.firstCaseOn && me && <ReplayPanel id={id} first={i.firstCaseOn} today={me.clock.now} color={color} />}

          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Every case, across bureaus</CardTitle>
              <ul className="flex gap-3 text-xs text-muted" aria-label="Bureau colours">
                {i.bureaus.map((b) => (
                  <li key={b.id} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: color(b.code) }} aria-hidden /> {b.code}
                  </li>
                ))}
              </ul>
            </CardHeader>
            <CardBody>
              {timeline.data?.length ? (
                <ol className="relative space-y-4 border-l border-line pl-6">
                  {timeline.data.map((e) => (
                    <li key={e.id} className="relative">
                      <span
                        className="absolute top-1 -left-[29px] size-3 rounded-full ring-2 ring-surface"
                        style={{ background: e.bureau ? color(e.bureau.code) : "#94a3b8" }}
                        aria-hidden
                      />
                      <p className="text-sm">
                        <span className="mr-1.5 rounded bg-page px-1.5 py-0.5 text-xs font-semibold" title={e.bureau?.name}>{e.bureau?.code ?? "—"}</span>
                        <span className="font-medium">
                          {e.type === "STATUS_CHANGED" && e.toStatus ? STEP_LABEL[e.toStatus] ?? "Status changed" : (EVENT_LABEL[e.type] ?? e.type)}
                        </span>{" "}
                        <Link href={`/cases/${e.case.id}`} className="text-accent hover:underline">{e.case.caseNo}</Link>
                        {e.toStatus && e.fromStatus !== e.toStatus && <span className="text-muted"> → {statusLabel[e.toStatus]}</span>}
                      </p>
                      <p className="text-xs text-muted">{formatDateTime(e.at)} · {e.actor?.name ?? "System"}</p>
                      {e.remarks && <p className="mt-0.5 text-xs">{e.remarks}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                timeline.isLoading ? <SkeletonLines lines={6} /> : <p className="text-sm text-muted">No activity yet.</p>
              )}
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Also written as</CardTitle></CardHeader>
            <CardBody>
              {i.aliases.length ? (
                <ul className="flex flex-wrap gap-2">
                  {i.aliases.map((a) => (
                    <li key={a.id} className="rounded-full border border-line bg-page px-3 py-1 text-xs" title={`Confirmed by ${a.confirmedBy?.name ?? "an officer"} on ${formatDate(a.createdAt)}`}>
                      {a.alias}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No other spellings confirmed yet. Linking cases with a different spelling adds one here.</p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader><CardTitle>Cases ({i.cases.length})</CardTitle></CardHeader>
            <ul className="divide-y divide-line">
              {i.cases.map((c) => (
                <li key={c.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/cases/${c.id}`} className="flex items-center gap-1.5 font-medium text-accent hover:underline">
                      <span className="size-2 rounded-full" style={{ background: color(c.bureau.code) }} aria-hidden />
                      {c.caseNo}
                    </Link>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="truncate text-xs">{c.subject}</p>
                  <p className="text-xs text-muted">
                    {formatDate(c.receivedOn)} · written as “{c.rawInstitutionName}”
                  </p>
                  {c.flags.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{c.flags.map((f) => <FlagBadge key={f} flag={f} />)}</div>}
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader><CardTitle>Responsiveness to notices</CardTitle></CardHeader>
            <CardBody><ResponsivenessDetail r={i.responsiveness} /></CardBody>
          </Card>

          {i.trustNetwork && (
            <Card>
              <CardHeader>
                <CardTitle>Trust network</CardTitle>
                <p className="text-xs text-muted">{i.trustNetwork.name} · {i.trustNetwork.openTotal} open cases across its colleges</p>
              </CardHeader>
              <CardBody className="space-y-3">
                {i.trustNetwork.patterns.length > 0 && (
                  <div className="rounded-lg bg-overlap-bg p-3 text-sm text-overlap" role="note">
                    <p className="flex items-center gap-1.5 font-semibold"><Network className="size-4" aria-hidden /> Same issue at several colleges</p>
                    <ul className="mt-1 list-disc pl-5 text-xs">
                      {i.trustNetwork.patterns.map((pt) => (
                        <li key={pt.issue}><span className="capitalize">{pt.issue}</span>: {pt.institutions.length} colleges</li>
                      ))}
                    </ul>
                  </div>
                )}
                <ul className="divide-y divide-line text-sm">
                  {i.trustNetwork.institutions.map((t) => (
                    <li key={t.id} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        {t.current ? (
                          <span className="font-medium">{t.name} <span className="text-xs font-normal text-muted">(this one)</span></span>
                        ) : (
                          <Link href={`/institutions/${t.id}`} className="font-medium text-accent hover:underline">{t.name}</Link>
                        )}
                        <span className="text-xs whitespace-nowrap text-muted tabular-nums">{t.open} open</span>
                      </div>
                      {Object.keys(t.issues).length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {Object.entries(t.issues).map(([issue, n]) => (
                            <span key={issue} className="rounded-full border border-line px-2 py-0.5 text-[11px] capitalize">{issue} · {n}</span>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}

/** Timeline Replay: drag back in time and see the cross-bureau picture on that day. */
function ReplayPanel({ id, first, today, color }: { id: string; first: string; today: string; color: (code: string) => string }) {
  const start = useMemo(() => new Date(`${isoDateIST(first)}T00:00:00Z`).getTime(), [first]);
  const end = useMemo(() => new Date(`${isoDateIST(today)}T00:00:00Z`).getTime(), [today]);
  const span = Math.max(0, Math.round((end - start) / DAY));
  const [offset, setOffset] = useState(span);
  const [settled, setSettled] = useState(span);
  useEffect(() => {
    const t = setTimeout(() => setSettled(offset), 250);
    return () => clearTimeout(t);
  }, [offset]);
  useEffect(() => {
    setOffset(span);
    setSettled(span);
  }, [span]);

  const date = new Date(start + offset * DAY).toISOString().slice(0, 10);
  const settledDate = new Date(start + settled * DAY).toISOString().slice(0, 10);
  const replay = useQuery({
    queryKey: ["institution", id, "replay", settledDate],
    queryFn: () => api<Replay>(`/institutions/${id}/replay?date=${settledDate}`),
    placeholderData: keepPreviousData,
  });
  const isToday = offset === span;
  const r = replay.data;

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><History className="size-4" aria-hidden /> Timeline replay</CardTitle>
        <p className="text-sm">
          View as of <span className="font-semibold">{formatDate(date)}</span>
          {isToday && <span className="text-muted"> (today)</span>}
        </p>
      </CardHeader>
      <CardBody className="space-y-4">
        <div>
          <input
            type="range"
            min={0}
            max={span}
            value={offset}
            onChange={(e) => setOffset(Number(e.target.value))}
            className="w-full accent-[#4338ca]"
            aria-label="Replay date"
            aria-valuetext={formatDate(date)}
          />
          <div className="flex justify-between text-xs text-muted">
            <span>First case · {formatDate(first)}</span>
            {!isToday && (
              <button className="text-accent hover:underline" onClick={() => setOffset(span)}>Back to today</button>
            )}
            <span>Today</span>
          </div>
        </div>

        {r && (
          <div className={cn("space-y-3 transition-opacity", replay.isFetching && "opacity-60")}>
            <div className="grid gap-2 sm:grid-cols-3">
              {r.perBureau.map((b) => (
                <div key={b.id} className="rounded-lg border border-line p-3 text-sm">
                  <p className="flex items-center gap-1.5 font-medium">
                    <span className="size-2.5 rounded-full" style={{ background: color(b.code) }} aria-hidden /> {b.code}
                  </p>
                  <p className="text-xs text-muted">{b.open} open · {b.disposed} disposed</p>
                </div>
              ))}
            </div>
            {r.cases.length === 0 ? (
              <p className="text-sm text-muted">No cases had been received by this date.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-1 text-left font-medium">Case</th>
                    <th className="py-1 text-left font-medium">With</th>
                    <th className="py-1 text-left font-medium">Status on that day</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.cases.map((c) => (
                    <tr key={c.id}>
                      <td className="py-1.5">
                        <Link href={`/cases/${c.id}`} className="font-medium text-accent hover:underline">{c.caseNo}</Link>
                        {c.linked && <Link2 className="ml-1 inline size-3.5 text-overlap" aria-label="Linked by then" />}
                      </td>
                      <td className="py-1.5">
                        <span className="inline-flex items-center gap-1.5" title={c.bureau.name}>
                          <span className="size-2 rounded-full" style={{ background: color(c.bureau.code) }} aria-hidden /> {c.bureau.code}
                        </span>
                      </td>
                      <td className="py-1.5"><StatusBadge status={c.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
