"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { SearchCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/fields";
import { FieldError, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";

export type Verification = { status: "NEEDS_CHECK" | "VERIFIED"; reasons: string[]; by?: string; at?: string; remarks?: string } | null;

/** Genuineness check: why this complaint should be verified, and a way to clear it. */
export function VerificationBanner({ caseId, caseNo, verification, canVerify }: { caseId: string; caseNo: string; verification: Verification; canVerify: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [remarks, setRemarks] = useState("");
  const verify = useMutation({
    mutationFn: () => api(`/cases/${caseId}/verify`, { method: "POST", json: { remarks } }),
    onSuccess: () => {
      setOpen(false);
      for (const k of [["case", caseId], ["case-events", caseId], ["cases"], ["me"]]) qc.invalidateQueries({ queryKey: k });
    },
  });
  if (verification?.status !== "NEEDS_CHECK") return null;
  const fieldError = verify.error instanceof ApiClientError ? verify.error.fields.remarks : undefined;

  return (
    <section className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-card border border-pending/30 bg-pending-bg p-4" role="status">
      <div className="text-sm">
        <p className="flex items-center gap-2 font-semibold text-pending">
          <SearchCheck className="size-4" aria-hidden /> Needs verification before action
        </p>
        <ul className="mt-1 list-disc pl-5">
          {verification.reasons.map((r) => <li key={r}>{r}</li>)}
        </ul>
        <p className="mt-1 text-xs text-muted">This is a prompt to check, not a judgement. Nothing has been rejected.</p>
      </div>
      {canVerify && <Button onClick={() => setOpen(true)}><SearchCheck className="size-4" aria-hidden /> Mark as verified</Button>}
      {open && (
        <Dialog open onClose={() => setOpen(false)} title={`Verify ${caseNo}`} description="Record how you checked that the complaint is genuine. The flag is removed and your note goes into the history.">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); verify.mutate(); }}>
            <div>
              <Label htmlFor="verify-remarks">How was it verified?</Label>
              <Textarea id="verify-remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} invalid={Boolean(fieldError)}
                placeholder="For example: spoke to the student; admission receipt seen." required />
              <FieldError>{fieldError ?? (verify.error && !fieldError ? verify.error.message : undefined)}</FieldError>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={verify.isPending}>Mark as verified</Button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
