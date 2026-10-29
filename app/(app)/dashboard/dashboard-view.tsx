"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  CircleDot,
  Clock,
  FolderOpen,
  GitMerge,
  ShieldAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Seal } from "@/components/brand/seal";
import { useMe } from "@/components/layout/use-me";
import { AgeingChart } from "@/components/dashboard/ageing-chart";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { WorkloadChart } from "@/components/dashboard/workload-chart";
import { ConfidenceMeter } from "@/components/overlaps/confidence-meter";
import { WhyList, type Reason } from "@/components/overlaps/why-list";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { ErrorState, Skeleton, SkeletonLines } from "@/components/ui/states";

type Summary = {
  kpis: { total: number; pending: number; underProcess: number; transferred: number; disposed: number; beyondTimeline: number };
  topInstitutions: { id: string; name: string; district: string | null; open: number }[];
  attention: { decisions: number; acks: number; deadline: number };
  highlight: {
    id: string;
    confidence: number;
    reasons: Reason[];
    institution: { id: string; name: string } | null;
    caseA: { id: string; caseNo: string; bureau: { name: string } };
    caseB: { id: string; caseNo: string; bureau: { name: string } } | null;
  } | null;
};
type Ageing = { open: number; buckets: { label: string; total: number; byBureau: Record<string, number> }[] };
type Workload = { id: string; code: string; name: string; pending: number; underProcess: number; transferred: number; beyondSla: number }[];

const REFRESH = 30_000;

export function DashboardView() {
  const { data: me } = useMe();
  const summary = useQuery({ queryKey: ["dashboard", "summary"], queryFn: () => api<Summary>("/dashboard/summary"), refetchInterval: REFRESH });
  const ageing = useQuery({ queryKey: ["dashboard", "ageing"], queryFn: () => api<Ageing>("/dashboard/ageing"), refetchInterval: REFRESH });
  const workload = useQuery({ queryKey: ["dashboard", "workload"], queryFn: () => api<Workload>("/dashboard/workload"), refetchInterval: REFRESH });
  const k = summary.data?.kpis;
  const a = summary.data?.attention;
  const scope = me?.user.role === "REGIONAL_OFFICER" ? me.user.region?.name : "All bureaus";

  const attention: { label: string; one: string; value: number | undefined; href: string; icon: LucideIcon; empty: string }[] = [
    { label: "decisions waiting for you", one: "decision waiting for you", value: a?.decisions, href: "/overlaps", icon: GitMerge, empty: "No overlaps or suggestions waiting" },
    { label: "final actions waiting for your acknowledgement", one: "final action waiting for your acknowledgement", value: a?.acks, href: "/coordination", icon: Clock, empty: "No acknowledgement requests" },
    { label: "deadline, transfer and ping-pong alerts", one: "deadline, transfer or ping-pong alert", value: a?.deadline, href: "/cases?view=beyond-sla", icon: AlertTriangle, empty: "No deadline alerts for you" },
  ];

  return (
    <>
      <WelcomeBanner name={me?.user.name} now={me?.clock.now} scope={scope} kpis={k} decisions={a?.decisions} />

      <section aria-label="Needs your attention" className="mb-6">
        <h2 className="eyebrow mb-2.5">Needs your attention</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {attention.map((x) => {
            const Icon = x.icon;
            const busy = (x.value ?? 0) > 0;
            if (x.value === undefined) {
              return <Skeleton key={x.label} className="h-[58px] rounded-card" />;
            }
            return (
              <Link
                key={x.label}
                href={x.href}
                className={cn(
                  "flex items-center gap-3 rounded-card border border-l-4 bg-surface p-4 shadow-card transition hover:-translate-y-px hover:shadow-lift",
                  busy ? "border-overlap/30 border-l-overlap" : "border-line border-l-disposed/60",
                )}
              >
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", busy ? "bg-overlap-bg text-overlap" : "bg-page text-muted")}>
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                {busy ? (
                  <p className="text-sm">
                    <span className="text-xl font-semibold tabular-nums">{x.value}</span> {x.value === 1 ? x.one : x.label}
                  </p>
                ) : (
                  <p className="flex items-center gap-1.5 text-sm text-muted">
                    <CheckCircle2 className="size-4 text-disposed" aria-hidden /> {x.empty}
                  </p>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      <section aria-label="Case totals" className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Total cases" value={k?.total} href="/cases" icon={FolderOpen} tone="neutral" hint="Across every bureau" />
        <KpiCard label="Pending" value={k?.pending} total={k?.total} href="/cases?bucket=pending" icon={Clock} tone="pending" hint="Received or assigned" />
        <KpiCard label="Under process" value={k?.underProcess} total={k?.total} href="/cases?bucket=underProcess" icon={CircleDot} tone="process" hint="Being worked on" />
        <KpiCard label="Disposed" value={k?.disposed} total={k?.total} href="/cases?bucket=disposed" icon={CheckCircle2} tone="disposed" hint="Closed with an outcome" />
        <KpiCard label="Transferred" value={k?.transferred} total={k?.total} href="/cases?bucket=transferred" icon={ArrowLeftRight} tone="transferred" hint="Not yet accepted" />
        <KpiCard label="Beyond timeline" value={k?.beyondTimeline} total={k?.total} href="/cases?view=beyond-sla" icon={ShieldAlert} tone="danger" hint="Open past the SLA date" />
      </section>

      {summary.error && <ErrorState className="mb-6" message="The dashboard totals could not be loaded." onRetry={() => summary.refetch()} />}
      {summary.data?.highlight && <HighlightedOverlap h={summary.data.highlight} />}

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Open cases by age</CardTitle>
            <p className="mt-0.5 text-xs text-muted">How long open cases have been waiting, from the date received</p>
          </CardHeader>
          <CardBody>
            {ageing.error ? <ErrorState onRetry={() => ageing.refetch()} /> : ageing.data ? <AgeingChart buckets={ageing.data.buckets} /> : <Skeleton className="h-56 w-full" />}
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Bureau workload</CardTitle>
            <p className="mt-0.5 text-xs text-muted">Open cases per bureau by stage · click a bar to open that bureau&apos;s cases</p>
          </CardHeader>
          <CardBody>
            {workload.error ? <ErrorState onRetry={() => workload.refetch()} /> : workload.data ? <WorkloadChart rows={workload.data} /> : <Skeleton className="h-48 w-full" />}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Institutions with the most open cases</CardTitle></CardHeader>
        <ul className="divide-y divide-line">
          {summary.data?.topInstitutions.map((t) => (
            <li key={t.id}>
              <Link href={`/institutions/${t.id}`} className="flex items-center gap-3 px-6 py-3 hover:bg-page">
                <Building2 className="size-4 text-muted" aria-hidden />
                <span className="flex-1">
                  <span className="font-medium">{t.name}</span>
                  {t.district && <span className="text-sm text-muted"> · {t.district}</span>}
                </span>
                <span className="text-sm tabular-nums">{t.open} open</span>
              </Link>
            </li>
          ))}
          {summary.data && !summary.data.topInstitutions.length && <li className="px-6 py-4 text-sm text-muted">No open cases.</li>}
          {!summary.data && !summary.error && <li className="px-6 py-4"><SkeletonLines lines={4} /></li>}
        </ul>
      </Card>
    </>
  );
}

function HighlightedOverlap({ h }: { h: NonNullable<Summary["highlight"]> }) {
  return (
    <section className="mb-6 rounded-card border border-overlap/40 bg-surface" aria-label="Highlighted overlap">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-overlap/20 bg-overlap-bg px-5 py-4">
        <div>
          <p className="flex items-center gap-2 font-semibold text-overlap">
            <Users className="size-4" aria-hidden /> Potential overlapping cases – coordination required
          </p>
          <p className="mt-0.5 text-sm">
            {h.institution?.name}:{" "}
            <Link href={`/cases/${h.caseA.id}`} className="font-medium text-accent hover:underline">{h.caseA.caseNo}</Link> ({h.caseA.bureau.name})
            {h.caseB && (
              <>
                {" "}and <Link href={`/cases/${h.caseB.id}`} className="font-medium text-accent hover:underline">{h.caseB.caseNo}</Link> ({h.caseB.bureau.name})
              </>
            )}
          </p>
        </div>
        <ConfidenceMeter value={h.confidence} className="w-40" />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <WhyList reasons={h.reasons} />
        <Link href="/overlaps" className={buttonVariants({ variant: "secondary" })}>Open in the overlaps inbox</Link>
      </div>
    </section>
  );
}

function greeting(iso?: string) {
  if (!iso) return "Welcome";
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date(iso)));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** Navy banner: who you are, what day it is (the demo clock's day), and the situation in one line. */
function WelcomeBanner({
  name,
  now,
  scope,
  kpis,
  decisions,
}: {
  name?: string;
  now?: string;
  scope?: string;
  kpis?: Summary["kpis"];
  decisions?: number;
}) {
  const day = now
    ? new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(now))
    : "";
  return (
    <section className="guilloche relative mb-7 overflow-hidden rounded-2xl px-6 py-6 text-white shadow-lift sm:px-8 sm:py-7">
      <div className="relative z-10 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-saffron uppercase">Overview · {scope ?? "All bureaus"}</p>
          <h1 className="mt-2 text-[26px] leading-tight font-semibold">
            {greeting(now)}
            {name ? `, ${name}` : ""}
          </h1>
          <p className="mt-1 text-sm text-navy-ink/80">{day}</p>
          {kpis && (
            <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-navy-ink">
              <span><span className="font-semibold text-white tabular-nums">{kpis.total}</span> cases on record</span>
              <span><span className="font-semibold text-white tabular-nums">{kpis.total - kpis.disposed}</span> open</span>
              <span><span className="font-semibold text-white tabular-nums">{kpis.beyondTimeline}</span> past their SLA date</span>
              {decisions !== undefined && (
                <span>
                  <span className="font-semibold text-white tabular-nums">{decisions}</span> {decisions === 1 ? "decision" : "decisions"} waiting for you
                </span>
              )}
            </p>
          )}
        </div>
        <Link
          href="/overlaps"
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-navy shadow-sm transition hover:bg-accent-soft"
        >
          <GitMerge className="size-4" aria-hidden /> Review overlaps
        </Link>
      </div>
      <Seal className="pointer-events-none absolute -top-16 -right-10 size-64 text-white/[0.06]" title="" />
    </section>
  );
}
