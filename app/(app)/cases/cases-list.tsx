"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, ChevronLeft, ChevronRight, FolderOpen, Plus, Search, X } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { useMe } from "@/components/layout/use-me";
import { useLookups } from "@/components/hooks/use-lookups";
import { FlagBadge, StatusBadge } from "@/components/cases/status-badge";
import { PriorityBadge, type PriorityInfo } from "@/components/cases/priority-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { api } from "@/lib/api-client";
import { caseStatuses, statusLabel, type CaseStatus } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type { NextAction } from "@/lib/engines/sla/next-action";
import { ErrorState, Skeleton } from "@/components/ui/states";

type Row = {
  id: string;
  caseNo: string;
  institution: { id: string; name: string; permanentId: string } | null;
  rawInstitutionName: string;
  bureau: { code: string; name: string };
  category: string;
  subject: string;
  status: CaseStatus;
  flags: string[];
  officer: { name: string } | null;
  ageDays: number;
  nextAction: NextAction;
  priority: PriorityInfo;
};
type Page = { total: number; page: number; pageSize: number; rows: Row[] };

const VIEWS = [
  { value: "", label: "All cases" },
  { value: "my-bureau", label: "My bureau" },
  { value: "beyond-sla", label: "Beyond SLA" },
  { value: "linked", label: "Linked" },
];

const BUCKET_LABEL: Record<string, string> = {
  pending: "Pending (received or assigned)",
  underProcess: "Under process (incl. awaiting reply, reopened)",
  transferred: "Transferred, not yet accepted",
  disposed: "Disposed",
};

const toneText = { normal: "text-ink", warning: "text-pending", danger: "text-danger", done: "text-muted" };

export function CasesList() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { data: me } = useMe();
  const { data: lookups } = useLookups();
  const [q, setQ] = useState(params.get("q") ?? "");

  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  const setParam = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    router.replace(`${pathname}?${next}`);
  };

  const query = params.toString();
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["cases", query],
    queryFn: () => api<Page>(`/cases?${query}`),
    placeholderData: keepPreviousData,
  });

  const searched = params.get("q")?.trim() ?? "";
  const institutions = useQuery({
    queryKey: ["institutions", "search", searched],
    queryFn: () => api<{ rows: { id: string; name: string; permanentId: string; district: string | null; openCases: number; totalCases: number }[] }>(
      `/institutions?q=${encodeURIComponent(searched)}`,
    ),
    enabled: searched.length >= 3,
  });

  const canRegister = me && me.user.role !== "ADMIN";
  const active = ["bureau", "region", "category", "status", "from", "to", "bucket"].filter((k) => params.get(k));
  const bucket = params.get("bucket");
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <PageHeader eyebrow="Case register"
        title="Cases"
        description="Every case across all bureaus. You can act on your own bureau's cases."
        actions={
          canRegister && (
            <Link href="/cases/new" className={buttonVariants({ variant: "primary" })}>
              <Plus className="size-4" aria-hidden /> Register case
            </Link>
          )
        }
      />

      <div className="mb-4 flex flex-wrap gap-1 border-b border-line" role="tablist" aria-label="Saved views">
        {VIEWS.map((v) => {
          const selected = (params.get("view") ?? "") === v.value;
          return (
            <button
              key={v.value}
              role="tab"
              aria-selected={selected}
              onClick={() => setParam({ view: v.value })}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm",
                selected ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-ink",
              )}
            >
              {v.label}
            </button>
          );
        })}
      </div>

      <form
        className="relative mb-3"
        onSubmit={(e) => {
          e.preventDefault();
          setParam({ q: q.trim() });
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by institution name, Permanent ID, Case ID or subject, then press Enter"
          aria-label="Search cases"
          className="h-10 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-sm focus:border-accent focus:outline-none"
        />
      </form>

      {institutions.data && institutions.data.rows.length > 0 && (
        <section className="mb-4 rounded-card border border-line bg-surface p-3" aria-label="Matching institutions">
          <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">Institutions matching “{searched}”</p>
          <ul className="flex flex-wrap gap-2">
            {institutions.data.rows.slice(0, 4).map((i) => (
              <li key={i.id}>
                <Link
                  href={`/institutions/${i.id}`}
                  className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:border-accent"
                >
                  <Building2 className="size-4 text-accent" aria-hidden />
                  <span>
                    <span className="font-medium">{i.name}</span>
                    <span className="block text-xs text-muted">
                      {i.permanentId} · {i.openCases} open of {i.totalCases} · Open Institution 360
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {bucket && (
          <span className="inline-flex h-8 items-center gap-2 rounded-full border border-accent bg-accent-soft px-3 text-xs font-medium text-accent">
            {BUCKET_LABEL[bucket] ?? bucket}
            <button onClick={() => setParam({ bucket: "" })} aria-label="Clear status group">
              <X className="size-3" aria-hidden />
            </button>
          </span>
        )}
        <FilterChip label="Bureau" value={params.get("bureau")} onChange={(v) => setParam({ bureau: v })}
          options={lookups?.bureaus.map((b) => ({ value: b.id, label: b.name })) ?? []} />
        <FilterChip label="Region" value={params.get("region")} onChange={(v) => setParam({ region: v })}
          options={lookups?.regions.map((r) => ({ value: r.id, label: r.name })) ?? []} />
        <FilterChip label="Category" value={params.get("category")} onChange={(v) => setParam({ category: v })}
          options={lookups?.categories.map((c) => ({ value: c, label: c })) ?? []} />
        <FilterChip label="Status" value={params.get("status")} onChange={(v) => setParam({ status: v })}
          options={caseStatuses.map((s) => ({ value: s, label: statusLabel[s] }))} />
        <DateChip label="Received from" value={params.get("from")} onChange={(v) => setParam({ from: v })} />
        <DateChip label="Received to" value={params.get("to")} onChange={(v) => setParam({ to: v })} />
        <label className="ml-auto inline-flex items-center gap-2 text-xs text-muted">
          Sort
          <select
            value={params.get("sort") ?? "received"}
            onChange={(e) => setParam({ sort: e.target.value === "received" ? "" : e.target.value })}
            className="h-8 rounded-full border border-line bg-surface px-3 text-xs text-ink"
            aria-label="Sort cases"
          >
            <option value="received">Newest first</option>
            <option value="priority">Priority first</option>
          </select>
        </label>
        {(active.length > 0 || params.get("q")) && (
          <button
            onClick={() => router.replace(params.get("view") ? `${pathname}?view=${params.get("view")}` : pathname)}
            className="text-sm text-accent hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      <Card className="overflow-hidden">
        {error ? (
          <ErrorState className="m-4" message={error.message} onRetry={() => refetch()} />
        ) : isLoading ? (
          <div className="divide-y divide-line">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex items-center gap-6 px-4 py-4">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </div>
        ) : !data?.rows.length ? (
          <EmptyState icon={FolderOpen} title="No cases match these filters">
            Try a shorter search or clear the filters.
          </EmptyState>
        ) : (
          <div className={cn("overflow-x-auto", isFetching && "opacity-70")}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-page text-xs text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Case ID</th>
                  <th className="px-4 py-3 font-medium">Institution</th>
                  <th className="px-4 py-3 font-medium">Bureau</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Officer</th>
                  <th className="px-4 py-3 text-right font-medium">Age</th>
                  <th className="px-4 py-3 font-medium">Next action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.rows.map((r) => (
                  <tr key={r.id} className="cursor-pointer align-top hover:bg-page" onClick={() => router.push(`/cases/${r.id}`)}>
                    <td className="px-4 py-3 font-medium whitespace-nowrap">
                      <Link href={`/cases/${r.id}`} className="font-mono text-[13px] text-accent hover:underline" onClick={(e) => e.stopPropagation()}>
                        {r.caseNo}
                      </Link>
                    </td>
                    <td className="max-w-64 px-4 py-3">
                      <p className="truncate">{r.institution?.name ?? r.rawInstitutionName}</p>
                      <p className="truncate text-xs text-muted">{r.subject}</p>
                    </td>
                    <td className="px-4 py-3" title={r.bureau.name}>{r.bureau.code}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{r.category}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge status={r.status} />
                        {r.priority && r.priority.level !== "Normal" && <PriorityBadge priority={r.priority} />}
                        {r.flags.map((f) => <FlagBadge key={f} flag={f} />)}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{r.officer?.name ?? <span className="text-muted">Not assigned</span>}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{r.ageDays} d</td>
                    <td className={cn("max-w-56 px-4 py-3", toneText[r.nextAction.tone])}>
                      <p className="font-medium">{r.nextAction.action}</p>
                      <p className="text-xs text-muted">{r.nextAction.who}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm text-muted">
            <span>
              {(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.total)} of {data.total} cases
            </span>
            <div className="flex items-center gap-1">
              <button
                className="rounded p-1.5 hover:bg-page disabled:opacity-40"
                disabled={data.page <= 1}
                onClick={() => setParam({ page: String(data.page - 1) })}
                aria-label="Previous page"
              >
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <span>Page {data.page} of {pages}</span>
              <button
                className="rounded p-1.5 hover:bg-page disabled:opacity-40"
                disabled={data.page >= pages}
                onClick={() => setParam({ page: String(data.page + 1) })}
                aria-label="Next page"
              >
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

const chip = "h-8 rounded-full border px-3 text-xs";

function FilterChip({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  const selected = options.find((o) => o.value === value);
  return (
    <span className="relative inline-flex items-center">
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className={cn(chip, "max-w-48 appearance-none truncate pr-7", selected ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface text-ink")}
      >
        <option value="">{label}: any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {label}: {o.label}
          </option>
        ))}
      </select>
      {selected && (
        <button onClick={() => onChange("")} className="absolute right-2 text-accent" aria-label={`Clear ${label}`}>
          <X className="size-3" aria-hidden />
        </button>
      )}
    </span>
  );
}

function DateChip({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string) => void }) {
  return (
    <label className={cn(chip, "inline-flex items-center gap-2", value ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface")}>
      {label}
      <input type="date" value={value ?? ""} onChange={(e) => onChange(e.target.value)} className="bg-transparent text-xs outline-none" />
    </label>
  );
}
