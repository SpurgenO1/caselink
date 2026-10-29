"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api-client";
import { formatDate } from "@/lib/utils";

type Status =
  | {
      database: "connected";
      authMode: string;
      clock: { now: string; offsetDays: number };
      lastSlaRunAt: string | null;
      counts: Record<string, number>;
    }
  | { database: "unreachable"; authMode: string };

/** Health page for demo day. Open it before every evaluation. */
export default function StatusPage() {
  const { data, error, isLoading } = useQuery({
    queryKey: ["status"],
    queryFn: () => api<Status>("/status"),
    refetchInterval: 30_000,
  });
  const ok = data?.database === "connected";

  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">CaseLink status</h1>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {isLoading ? (
              "Checking…"
            ) : ok ? (
              <>
                <CheckCircle2 className="size-5 text-disposed" aria-hidden /> Database connected
              </>
            ) : (
              <>
                <XCircle className="size-5 text-danger" aria-hidden /> Database unreachable
              </>
            )}
          </CardTitle>
        </CardHeader>
        {error && <CardBody className="text-danger">{error.message}</CardBody>}
        {data?.database === "connected" && (
          <CardBody>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted">Auth mode</dt>
              <dd>{data.authMode === "supabase" ? "Supabase Auth" : "Local (demo password)"}</dd>
              <dt className="text-muted">System date</dt>
              <dd>
                {formatDate(data.clock.now)}
                {data.clock.offsetDays !== 0 && ` (moved ${data.clock.offsetDays} days)`}
              </dd>
              <dt className="text-muted">Last SLA check</dt>
              <dd>{data.lastSlaRunAt ? new Date(data.lastSlaRunAt).toLocaleString("en-IN") : "Not run yet"}</dd>
              {Object.entries(data.counts).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted capitalize">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        )}
      </Card>
    </main>
  );
}
