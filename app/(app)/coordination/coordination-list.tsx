"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Clock, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/utils";
import { ErrorState, SkeletonLines } from "@/components/ui/states";

type Group = {
  id: string;
  institution: { id: string; name: string; permanentId: string };
  leadBureau: { code: string; name: string } | null;
  leadConfirmed: boolean;
  bureaus: { code: string; name: string }[];
  caseCount: number;
  openCount: number;
  pendingAcks: number;
  updatedAt: string;
};

export function CoordinationList() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["groups"],
    queryFn: () => api<Group[]>("/groups"),
    refetchInterval: 30_000,
  });

  return (
    <>
      <PageHeader eyebrow="Lead bureau protocol"
        title="Coordination"
        description="Linked cases about one institution. One bureau leads; the others observe and coordinate before final actions."
      />
      {error ? (
        <ErrorState message={error.message} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Card className="p-5"><SkeletonLines lines={4} /></Card>
      ) : !data?.length ? (
        <Card>
          <EmptyState icon={Users} title="No linked cases yet">
            Groups appear here when an officer links cases in the overlaps inbox.
          </EmptyState>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {data.map((g) => (
              <li key={g.id}>
                <Link href={`/coordination/${g.id}`} className="flex flex-wrap items-center gap-4 px-5 py-4 hover:bg-page">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{g.institution.name}</p>
                    <p className="text-xs text-muted">
                      {g.caseCount} cases ({g.openCount} open) · {g.bureaus.map((b) => b.code).join(", ")} · updated {formatDateTime(g.updatedAt)}
                    </p>
                  </div>
                  <p className="text-sm">
                    Lead: <span className="font-medium">{g.leadBureau?.name ?? "not set"}</span>
                    {g.leadBureau && !g.leadConfirmed && <span className="text-muted"> (proposed)</span>}
                  </p>
                  {g.pendingAcks > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-pending-bg px-2 py-0.5 text-xs font-medium text-pending">
                      <Clock className="size-3" aria-hidden /> {g.pendingAcks} waiting for acknowledgement
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
