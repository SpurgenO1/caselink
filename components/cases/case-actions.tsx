"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AlertTriangle, ArrowLeftRight, CheckCircle2, Clock, Inbox, PenLine, RotateCcw, UserCheck } from "lucide-react";
import { useLookups } from "@/components/hooks/use-lookups";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select, Textarea } from "@/components/ui/fields";
import { FieldError, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import { actionLabel, outcomeTypeLabel, outcomeTypes, type CaseAction } from "@/lib/schemas";

type Kind = "record" | "assign" | "transfer" | "accept" | "dispose" | "reopen";

type Props = {
  caseId: string;
  caseNo: string;
  bureauId: string;
  bureauName: string;
  regionId: string | null;
  allowed: CaseAction[];
};

const RECORD_KINDS = ["START", "NOTICE_SENT", "REPLY_RECEIVED", "NOTE"] as const;

/** Body of a 409 ACTION_CONFLICT: a linked case is open elsewhere, or this bureau observes. */
type Conflict = {
  message: string;
  cases: { id: string; caseNo: string; status: string; bureau: string }[];
  lead: { id: string; name: string } | null;
  needsAck: boolean;
};

export function CaseActions(props: Props) {
  const { allowed } = props;
  const [open, setOpen] = useState<Kind | null>(null);
  const has = (a: CaseAction) => allowed.includes(a);
  const canRecord = RECORD_KINDS.some(has);

  // One primary button per screen: accepting a transfer outranks recording an action.
  const primary: Kind | null = has("ACCEPT") ? "accept" : canRecord ? "record" : has("REOPEN") ? "reopen" : null;

  const buttons: { kind: Kind; show: boolean; label: string; icon: typeof PenLine }[] = [
    { kind: "accept", show: has("ACCEPT"), label: "Accept transfer", icon: Inbox },
    { kind: "record", show: canRecord, label: "Record action", icon: PenLine },
    { kind: "assign", show: has("ASSIGN"), label: "Assign officer", icon: UserCheck },
    { kind: "transfer", show: has("TRANSFER"), label: "Transfer", icon: ArrowLeftRight },
    { kind: "dispose", show: has("DISPOSE"), label: "Dispose", icon: CheckCircle2 },
    { kind: "reopen", show: has("REOPEN"), label: "Reopen", icon: RotateCcw },
  ];
  const visible = buttons.filter((b) => b.show);

  if (visible.length === 0) {
    return <p className="text-sm text-muted">You can view this case. Only the bureau handling it can act on it.</p>;
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {visible.map(({ kind, label, icon: Icon }) => (
          <Button key={kind} variant={kind === primary ? "primary" : "secondary"} onClick={() => setOpen(kind)}>
            <Icon className="size-4" aria-hidden /> {label}
          </Button>
        ))}
      </div>
      {open && <ActionDialog {...props} kind={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function ActionDialog({ kind, onClose, caseId, caseNo, bureauId, bureauName, regionId, allowed }: Props & { kind: Kind; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: lookups } = useLookups();
  const recordKinds = RECORD_KINDS.filter((k) => allowed.includes(k));
  const [recordKind, setRecordKind] = useState<string>(recordKinds[0] ?? "NOTE");
  const [text, setText] = useState("");
  const [choice, setChoice] = useState("");
  const [outcomeType, setOutcomeType] = useState<string>("");
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [conflictReason, setConflictReason] = useState("");
  const [held, setHeld] = useState<string | null>(null);
  const confirm = conflict ? { confirmConflict: true, conflictReason } : {};

  const request: Record<Kind, () => { path: string; json: unknown }> = {
    record: () => ({ path: "actions", json: { kind: recordKind, remarks: text } }),
    assign: () => ({ path: "assign", json: { assigneeId: choice, remarks: text || undefined } }),
    transfer: () => ({ path: "transfer", json: { toBureauId: choice, reason: text, ...confirm } }),
    accept: () => ({ path: "accept", json: { remarks: text || undefined } }),
    dispose: () => ({ path: "dispose", json: { outcome: text, outcomeType, ...confirm } }),
    reopen: () => ({ path: "reopen", json: { reason: text } }),
  };

  const run = useMutation({
    mutationFn: () => {
      const { path, json } = request[kind]();
      return api<{ held?: boolean }>(`/cases/${caseId}/${path}`, { method: "POST", json });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["case", caseId] });
      qc.invalidateQueries({ queryKey: ["case-events", caseId] });
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["group"] });
      if (res?.held) {
        setHeld(
          `Sent to ${conflict?.lead?.name ?? "the lead bureau"} for acknowledgement. The case stays open until they acknowledge it; you will see their answer here.`,
        );
      } else onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code === "ACTION_CONFLICT") setConflict(err.body as unknown as Conflict);
    },
  });
  const fields = run.error instanceof ApiClientError ? run.error.fields : {};
  const textError = fields.remarks ?? fields.reason ?? fields.outcome;

  const officers =
    lookups?.officers.filter((o) => (o.role === "REGIONAL_OFFICER" ? o.regionId === regionId : o.bureauId === bureauId)) ?? [];
  const bureaus = lookups?.bureaus.filter((b) => b.id !== bureauId) ?? [];

  const copy: Record<Kind, { title: string; description: React.ReactNode; textLabel: string; submit: string; textRequired: boolean }> = {
    record: {
      title: "Record action",
      description: `Adds a time-stamped entry to ${caseNo}. Some actions also move the case to its next status.`,
      textLabel: "Remarks",
      submit: "Save action",
      textRequired: true,
    },
    assign: {
      title: "Assign officer",
      description: `Names the officer responsible for ${caseNo} in ${bureauName}.`,
      textLabel: "Remarks (optional)",
      submit: "Assign",
      textRequired: false,
    },
    transfer: {
      title: "Transfer case",
      description: (
        <>
          {caseNo} will leave {bureauName} and wait for the other bureau to accept it. Your bureau will no longer be able to act
          on it. If it is not accepted in time, senior management is alerted.
        </>
      ),
      textLabel: "Reason for transfer",
      submit: "Transfer case",
      textRequired: true,
    },
    accept: {
      title: "Accept transfer",
      description: `${caseNo} becomes your bureau's case and is assigned to you.`,
      textLabel: "Remarks (optional)",
      submit: "Accept case",
      textRequired: false,
    },
    dispose: {
      title: "Dispose case",
      description: (
        <>
          {caseNo} will be closed with the outcome you record. Nothing is deleted: the case stays in the history and can be
          reopened if the closure turns out to be wrong.
        </>
      ),
      textLabel: "Outcome",
      submit: "Dispose case",
      textRequired: true,
    },
    reopen: {
      title: "Reopen case",
      description: `${caseNo} goes back to “Under process”. The earlier outcome stays in the history.`,
      textLabel: "Reason for reopening",
      submit: "Reopen case",
      textRequired: true,
    },
  };
  const c = copy[kind];
  const needsChoice = kind === "assign" || kind === "transfer";
  const isConflictError = run.error instanceof ApiClientError && run.error.code === "ACTION_CONFLICT";

  if (held) {
    return (
      <Dialog open onClose={onClose} title="Held for the lead bureau">
        <p className="flex gap-2 text-sm">
          <Clock className="mt-0.5 size-4 shrink-0 text-pending" aria-hidden /> {held}
        </p>
        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={onClose}>OK</Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={onClose} title={conflict ? "Coordination required" : c.title} description={conflict ? undefined : c.description}>
      {conflict && (
        <section className="mb-4 rounded-lg border border-overlap/30 bg-overlap-bg p-4 text-sm" role="alert">
          <p className="flex items-center gap-2 font-semibold text-overlap">
            <AlertTriangle className="size-4" aria-hidden /> {conflict.message}
          </p>
          {conflict.cases.length > 0 && (
            <>
              <p className="mt-2">Linked cases still open in other bureaus:</p>
              <ul className="mt-1 list-disc pl-5">
                {conflict.cases.map((o) => (
                  <li key={o.id}>{o.caseNo} · {o.bureau}</li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-2">
            {conflict.needsAck
              ? `If you continue, your request goes to ${conflict.lead?.name} and is held until they acknowledge it. Nothing changes on the case until then.`
              : "If you continue, the reason you give is recorded with the action so the other bureau can see why."}
          </p>
        </section>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate();
        }}
      >
        {kind === "record" && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">What happened?</legend>
            <div className="grid gap-2">
              {recordKinds.map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="kind" value={k} checked={recordKind === k} onChange={() => setRecordKind(k)} />
                  {k === "NOTE" ? "Add a remark only (status unchanged)" : actionLabel[k]}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {kind === "assign" && (
          <div>
            <Label htmlFor="assignee">Officer</Label>
            <Select id="assignee" value={choice} onChange={(e) => setChoice(e.target.value)} invalid={Boolean(fields.assigneeId)} required>
              <option value="">Choose…</option>
              {officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </Select>
            <FieldError>{fields.assigneeId}</FieldError>
          </div>
        )}
        {kind === "dispose" && (
          <div>
            <Label htmlFor="outcomeType">Result</Label>
            <Select id="outcomeType" value={outcomeType} onChange={(e) => setOutcomeType(e.target.value)} required>
              <option value="">Choose…</option>
              {outcomeTypes.map((t) => <option key={t} value={t}>{outcomeTypeLabel[t]}</option>)}
            </Select>
            <p className="mt-1 text-xs text-muted">If a linked case in another bureau was closed with the opposite result, both cases are flagged.</p>
          </div>
        )}
        {kind === "transfer" && (
          <div>
            <Label htmlFor="toBureau">Send to</Label>
            <Select id="toBureau" value={choice} onChange={(e) => setChoice(e.target.value)} invalid={Boolean(fields.toBureauId)} required>
              <option value="">Choose a bureau…</option>
              {bureaus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
            <FieldError>{fields.toBureauId}</FieldError>
          </div>
        )}
        <div>
          <Label htmlFor="text">{c.textLabel}</Label>
          <Textarea id="text" rows={4} value={text} onChange={(e) => setText(e.target.value)} invalid={Boolean(textError)} required={c.textRequired} />
          <FieldError>{textError}</FieldError>
        </div>
        {conflict && (
          <div>
            <Label htmlFor="conflictReason">Why go ahead now?</Label>
            <Textarea id="conflictReason" rows={3} value={conflictReason} onChange={(e) => setConflictReason(e.target.value)}
              invalid={Boolean(fields.conflictReason)} required />
            <FieldError>{fields.conflictReason}</FieldError>
          </div>
        )}
        {run.error && !isConflictError && !textError && !fields.assigneeId && !fields.toBureauId && !fields.conflictReason && (
          <FieldError>{run.error.message}</FieldError>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant={kind === "dispose" ? "danger" : "primary"}
            disabled={run.isPending || (needsChoice && !choice) || (kind === "dispose" && !outcomeType)}
          >
            {run.isPending ? "Saving…" : conflict?.needsAck ? "Send for acknowledgement" : conflict ? `${c.submit} anyway` : c.submit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
