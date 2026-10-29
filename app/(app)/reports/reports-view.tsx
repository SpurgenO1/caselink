"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BarChart3, Building2, CalendarRange, Clock, FileDown, FileSpreadsheet, GitMerge, Map as MapIcon, Timer, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { useMe } from "@/components/layout/use-me";
import { useLookups } from "@/components/hooks/use-lookups";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/fields";
import { Input, Label } from "@/components/ui/input";
import { AuditVerify } from "@/components/admin/audit-verify";
import { api } from "@/lib/api-client";
import type { ReportType } from "@/lib/schemas";
import { cn, formatDateTime } from "@/lib/utils";
import { ErrorState, SkeletonLines } from "@/components/ui/states";

type Report = {
  title: string;
  subtitle: string;
  columns: { key: string; label: string; numeric?: boolean }[];
  rows: Record<string, string | number | null>[];
  totals?: Record<string, string | number | null>;
  generatedAt: string;
};

const CARDS: { type: ReportType; title: string; description: string; icon: LucideIcon }[] = [
  { type: "bureau", title: "Bureau-wise status", description: "Cases per bureau by status, beyond SLA and disposal rate.", icon: BarChart3 },
  { type: "region", title: "Region-wise status", description: "The same view per regional office.", icon: MapIcon },
  { type: "institution", title: "Institution history", description: "Every case about one institution, across bureaus.", icon: Building2 },
  { type: "ageing", title: "Ageing", description: "Open cases per bureau by how long they have been open.", icon: Clock },
  { type: "disposal", title: "Disposal rate", description: "Disposed in the period, on time or late, average days.", icon: Timer },
  { type: "overlaps", title: "Overlaps", description: "Suggestions raised, linked or rejected, by type.", icon: GitMerge },
  { type: "periodic", title: "Monthly / quarterly", description: "Received, disposed and still open per period.", icon: CalendarRange },
];

export function ReportsView() {
  const { data: me } = useMe();
  const { data: lookups } = useLookups();
  const [type, setType] = useState<ReportType>("bureau");
  const [f, setF] = useState({ from: "", to: "", bureau: "", region: "", institution: "", period: "month" });
  const [instSearch, setInstSearch] = useState("");

  const params = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
  const ready = type !== "institution" || Boolean(f.institution);
  const report = useQuery({
    queryKey: ["report", type, params.toString()],
    queryFn: () => api<Report>(`/reports/${type}?${params}`),
    enabled: ready,
    placeholderData: keepPreviousData,
  });
  const institutions = useQuery({
    queryKey: ["institutions", "picker", instSearch],
    queryFn: () => api<{ rows: { id: string; name: string; permanentId: string }[] }>(`/institutions?q=${encodeURIComponent(instSearch)}`),
    enabled: type === "institution",
  });
  const exportHref = (format: "csv" | "pdf") => `/api/v1/reports/${type}?${new URLSearchParams({ ...Object.fromEntries(params), format })}`;
  const regional = me?.user.role === "REGIONAL_OFFICER";
  const usesDates = !["ageing", "institution"].includes(type);
  const canVerify = me?.user.role === "SENIOR_MANAGEMENT" || me?.user.role === "ADMIN";

  return (
    <>
      <PageHeader eyebrow="Reports & audit" title="Reports" description={regional ? `Your region only: ${me?.user.region?.name}` : "Choose a report, set the filters, then export."} />

      <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Reports">
        {CARDS.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.type}
              onClick={() => setType(c.type)}
              aria-pressed={type === c.type}
              className={cn(
                "flex flex-col items-start justify-start rounded-card border bg-surface p-4 text-left hover:border-accent",
                type === c.type ? "border-accent ring-2 ring-accent/20" : "border-line",
              )}
            >
              <Icon className="size-5 text-accent" aria-hidden />
              <p className="mt-2 font-medium">{c.title}</p>
              <p className="text-xs text-muted">{c.description}</p>
            </button>
          );
        })}
      </section>

      <Card className="mb-6">
        <CardBody className="flex flex-wrap items-end gap-3">
          {type === "institution" && (
            <div className="w-full sm:w-96">
              <Label htmlFor="inst">Institution</Label>
              <Input id="inst" placeholder="Type to search…" value={instSearch} onChange={(e) => setInstSearch(e.target.value)} />
              <Select className="mt-2" value={f.institution} onChange={(e) => setF((x) => ({ ...x, institution: e.target.value }))} aria-label="Choose institution">
                <option value="">Choose…</option>
                {institutions.data?.rows.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.permanentId})</option>)}
              </Select>
            </div>
          )}
          {usesDates && (
            <>
              <div>
                <Label htmlFor="from">{type === "disposal" ? "Disposed from" : type === "overlaps" ? "Raised from" : "Received from"}</Label>
                <Input id="from" type="date" value={f.from} onChange={(e) => setF((x) => ({ ...x, from: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="to">to</Label>
                <Input id="to" type="date" value={f.to} onChange={(e) => setF((x) => ({ ...x, to: e.target.value }))} />
              </div>
            </>
          )}
          {!["institution", "overlaps"].includes(type) && (
            <div className="w-56">
              <Label htmlFor="bureau">Bureau</Label>
              <Select id="bureau" value={f.bureau} onChange={(e) => setF((x) => ({ ...x, bureau: e.target.value }))}>
                <option value="">All bureaus</option>
                {lookups?.bureaus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </div>
          )}
          {!regional && type !== "institution" && (
            <div className="w-56">
              <Label htmlFor="region">Region</Label>
              <Select id="region" value={f.region} onChange={(e) => setF((x) => ({ ...x, region: e.target.value }))}>
                <option value="">All regions</option>
                {lookups?.regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </div>
          )}
          {type === "periodic" && (
            <div className="w-40">
              <Label htmlFor="period">Group by</Label>
              <Select id="period" value={f.period} onChange={(e) => setF((x) => ({ ...x, period: e.target.value }))}>
                <option value="month">Month</option>
                <option value="quarter">Quarter</option>
              </Select>
            </div>
          )}
          <div className="ml-auto flex gap-2">
            <a href={ready ? exportHref("csv") : undefined} aria-disabled={!ready} className={cn(buttonVariants({ variant: "secondary" }), !ready && "pointer-events-none opacity-50")}>
              <FileSpreadsheet className="size-4" aria-hidden /> CSV
            </a>
            <a href={ready ? exportHref("pdf") : undefined} aria-disabled={!ready} className={cn(buttonVariants({ variant: "primary" }), !ready && "pointer-events-none opacity-50")}>
              <FileDown className="size-4" aria-hidden /> Export PDF
            </a>
          </div>
        </CardBody>
      </Card>

      <Card className="mb-6 overflow-hidden">
        {!ready ? (
          <CardBody><p className="text-sm text-muted">Choose an institution to see its history.</p></CardBody>
        ) : report.error ? (
          <CardBody><ErrorState message={report.error.message} onRetry={() => report.refetch()} /></CardBody>
        ) : !report.data ? (
          <CardBody><SkeletonLines lines={6} /></CardBody>
        ) : (
          <>
            <CardHeader>
              <CardTitle>{report.data.title}</CardTitle>
              <p className="text-sm text-muted">{report.data.subtitle} · generated {formatDateTime(report.data.generatedAt)}</p>
            </CardHeader>
            <div className={cn("overflow-x-auto", report.isFetching && "opacity-60")}>
              <table className="w-full text-sm">
                <thead className="border-b border-line bg-page text-xs text-muted">
                  <tr>
                    {report.data.columns.map((c) => (
                      <th key={c.key} className={cn("px-4 py-2.5 font-medium", c.numeric ? "text-right" : "text-left")}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {report.data.rows.map((row, i) => (
                    <tr key={i}>
                      {report.data!.columns.map((c) => (
                        <td key={c.key} className={cn("px-4 py-2", c.numeric && "text-right tabular-nums")}>{row[c.key] ?? "–"}</td>
                      ))}
                    </tr>
                  ))}
                  {report.data.rows.length === 0 && (
                    <tr><td colSpan={report.data.columns.length} className="px-4 py-6 text-center text-muted">No cases match these filters.</td></tr>
                  )}
                </tbody>
                {report.data.totals && (
                  <tfoot className="border-t-2 border-line font-semibold">
                    <tr>
                      {report.data.columns.map((c) => (
                        <td key={c.key} className={cn("px-4 py-2", c.numeric && "text-right tabular-nums")}>{report.data!.totals![c.key] ?? "–"}</td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </>
        )}
      </Card>

      {canVerify && <AuditVerify />}
    </>
  );
}
