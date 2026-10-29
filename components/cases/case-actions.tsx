"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeftRight, CheckCircle2, Inbox, PenLine, RotateCcw, UserCheck } from "lucide-react";
import { useLookups } from "@/components/hooks/use-lookups";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select, Textarea } from "@/components/ui/fields";
import { FieldError, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import { actionLabel, type CaseAction } from "@/lib/schemas";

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

  const request: Record<Kind, () => { path: string; json: unknown }> = {
    record: () => ({ path: "actions", json: { kind: recordKind, remarks: text } }),
    assign: () => ({ path: "assign", json: { assigneeId: choice, remarks: text || undefined } }),
    transfer: () => ({ path: "transfer", json: { toBureauId: choice, reason: text } }),
    accept: () => ({ path: "accept", json: { remarks: text || undefined } }),
    dispose: () => ({ path: "dispose", json: { outcome: text } }),
    reopen: () => ({ path: "reopen", json: { reason: text } }),
  };

  const run = useMutation({
    mutationFn: () => {
      const { path, json } = request[kind]();
      return api(`/cases/${caseId}/${path}`, { method: "POST", json });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["case", caseId] });
      qc.invalidateQueries({ queryKey: ["case-events", caseId] });
      qc.invalidateQueries({ queryKey: ["cases"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      onClose();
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

  return (
    <Dialog open onClose={onClose} title={c.title} description={c.description}>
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
        {run.error && !textError && !fields.assigneeId && !fields.toBureauId && <FieldError>{run.error.message}</FieldError>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant={kind === "dispose" ? "danger" : "primary"}
            disabled={run.isPending || (needsChoice && !choice)}
          >
            {run.isPending ? "Saving…" : c.submit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
