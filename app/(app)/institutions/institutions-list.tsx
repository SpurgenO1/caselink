"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { api } from "@/lib/api-client";
import { ResponsivenessLabel, type ResponsivenessInfo } from "@/components/institutions/responsiveness";
import { ErrorState, SkeletonLines } from "@/components/ui/states";

type Page = {
  total: number;
  page: number;
  pageSize: number;
  rows: {
    id: string; name: string; permanentId: string; district: string | null; state: string | null;
    region: { code: string; name: string } | null; trust: { name: string } | null; openCases: number; totalCases: number;
    responsiveness: ResponsivenessInfo;
  }[];
};

export function InstitutionsList() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  useEffect(() => setQ(params.get("q") ?? ""), [params]);
  const page = Number(params.get("page") ?? 1);

  const query = params.toString();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["institutions", "list", query],
    queryFn: () => api<Page>(`/institutions?${query}`),
    placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const go = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    router.replace(`${pathname}?${p}`);
  };

  return (
    <>
      <PageHeader eyebrow="Institution 360" title="Institutions" description="Every institution on record, with its cases across all bureaus." />
      <form className="relative mb-4" onSubmit={(e) => { e.preventDefault(); go({ q: q.trim(), page: "" }); }}>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name, confirmed spelling, Permanent ID or district, then press Enter"
          aria-label="Search institutions"
          className="h-10 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-sm focus:border-accent focus:outline-none"
        />
      </form>
      <Card className="overflow-hidden">
        {error ? (
          <ErrorState className="m-4" message={error.message} onRetry={() => refetch()} />
        ) : isLoading ? (
          <div className="p-6"><SkeletonLines lines={8} /></div>
        ) : !data?.rows.length ? (
          <EmptyState icon={Building2} title="No institution matches">Try part of the name, a district or the Permanent ID.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-page text-xs text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Institution</th>
                  <th className="px-4 py-3 font-medium">Permanent ID</th>
                  <th className="px-4 py-3 font-medium">Place</th>
                  <th className="px-4 py-3 font-medium">Region</th>
                  <th className="px-4 py-3 font-medium">Responds to notices</th>
                  <th className="px-4 py-3 text-right font-medium">Open cases</th>
                  <th className="px-4 py-3 text-right font-medium">All cases</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.rows.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-page" onClick={() => router.push(`/institutions/${r.id}`)}>
                    <td className="px-4 py-3">
                      <Link href={`/institutions/${r.id}`} className="font-medium text-accent hover:underline" onClick={(e) => e.stopPropagation()}>{r.name}</Link>
                      {r.trust && <p className="text-xs text-muted">{r.trust.name}</p>}
                    </td>
                    <td className="px-4 py-3 font-mono text-[13px]">{r.permanentId}</td>
                    <td className="px-4 py-3">{r.district}, {r.state}</td>
                    <td className="px-4 py-3" title={r.region?.name}>{r.region?.code}</td>
                    <td className="px-4 py-3"><ResponsivenessLabel r={r.responsiveness} /></td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.openCases}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.totalCases}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > data.pageSize && (
          <div className="flex items-center justify-end gap-1 border-t border-line px-4 py-3 text-sm text-muted">
            <button className="rounded p-1.5 hover:bg-page disabled:opacity-40" disabled={page <= 1} onClick={() => go({ page: String(page - 1) })} aria-label="Previous page">
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span>Page {page} of {pages}</span>
            <button className="rounded p-1.5 hover:bg-page disabled:opacity-40" disabled={page >= pages} onClick={() => go({ page: String(page + 1) })} aria-label="Next page">
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        )}
      </Card>
    </>
  );
}
