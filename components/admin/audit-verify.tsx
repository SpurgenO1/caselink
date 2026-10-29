"use client";

import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, ShieldCheck, ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { cn, formatDateTime } from "@/lib/utils";

type Verify = { ok: boolean; checked: number; brokenAtSeq?: number; reason?: string; latest: { seq: number; hash: string } | null; verifiedAt: string };

/** Recomputes every hash in the action history: proof that nothing was changed after the fact. */
export function AuditVerify() {
  const run = useMutation({ mutationFn: () => api<Verify>("/admin/audit/verify") });
  const r = run.data;
  return (
    <Card>
      <CardHeader><CardTitle>Audit chain</CardTitle></CardHeader>
      <CardBody className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-xl text-sm text-muted">
          Every action is stored with a hash of the one before it. Verifying recomputes the whole chain, so any record changed
          or removed after the fact shows up here.
        </p>
        <Button onClick={() => run.mutate()} disabled={run.isPending}>
          <ShieldCheck className="size-4" aria-hidden /> {run.isPending ? "Verifying…" : "Verify audit chain"}
        </Button>
        {r && (
          <div className={cn("w-full rounded-lg p-3 text-sm", r.ok ? "bg-disposed-bg text-disposed" : "bg-danger-bg text-danger")} role="status">
            {r.ok ? (
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="size-4" aria-hidden /> Intact: all {r.checked.toLocaleString("en-IN")} actions verified
                {r.latest && <span className="font-normal">· latest #{r.latest.seq}, hash {r.latest.hash.slice(0, 16)}…</span>}
              </p>
            ) : (
              <p className="flex items-center gap-2 font-medium">
                <ShieldX className="size-4" aria-hidden /> Broken at action #{r.brokenAtSeq}: {r.reason}
              </p>
            )}
            <p className="text-xs opacity-80">Checked {formatDateTime(r.verifiedAt)}</p>
          </div>
        )}
        <FieldError>{run.error?.message}</FieldError>
      </CardBody>
    </Card>
  );
}
