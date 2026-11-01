"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Crown, Download, Eye, Mail, RotateCcw, Scale, Send, ShieldCheck, ShieldX } from "lucide-react";
import { FlagBadge, StatusBadge } from "@/components/cases/status-badge";
import { useMe } from "@/components/layout/use-me";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Select, Textarea } from "@/components/ui/fields";
import { FieldError, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import type { CaseStatus } from "@/lib/schemas";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { ErrorState, retryUnlessMissing, PageSkeleton } from "@/components/ui/states";

type Bureau = { id: string; code: string; name: string };
type Group = {
  id: string;
  institution: { id: string; name: string; permanentId: string; district: string | null; state: string | null };
  leadBureau: Bureau | null;
  leadConfirmed: boolean;
  leadConfirmedBy: { name: string } | null;
  bureaus: Bureau[];
  cases: {
    id: string; caseNo: string; status: CaseStatus; subject: string; receivedOn: string; flags: string[];
    bureau: Bureau; assignedTo: { name: string } | null;
  }[];
  ackRequests: {
    id: string; action: string; status: "PENDING" | "APPROVED" | "REJECTED" | "OVERRIDDEN"; createdAt: string; decidedAt: string | null;
    payload: { outcome?: string; reason?: string; conflictReason?: string; toBureauId?: string };
    case: { id: string; caseNo: string; bureau: { name: string } };
    requestedBy: { name: string };
    decidedBy: { name: string } | null;
  }[];
  notes: {
    id: string; body: string; sentAt: string;
    fromBureau: { code: string; name: string }; toBureau: { code: string; name: string }; sentBy: { name: string };
  }[];
  activity: { id: string; type: string; remarks: string | null; at: string; actor: { name: string } | null; bureau: { code: string } | null; case: { caseNo: string } | null }[];
  can: { proposeLead: boolean; confirmLead: boolean; decideAcks: boolean; sendNote: boolean };
};

const ACTIVITY: Record<string, string> = {
  LINKED: "Linked",
  LEAD_PROPOSED: "Lead proposed",
  LEAD_CONFIRMED: "Lead confirmed",
  ACK_REQUESTED: "Final action held",
  ACK_APPROVED: "Acknowledged",
  ACK_OVERRIDDEN: "Acknowledged by senior management",
  ACK_REJECTED: "Not agreed",
  NOTE_SENT: "Coordination note sent",
  CONTRADICTION_FOUND: "Opposite outcomes found",
};

export function GroupView({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data: g, error, isLoading, refetch } = useQuery({
    queryKey: ["group", id],
    queryFn: () => api<Group>(`/groups/${id}`),
    refetchInterval: 30_000,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["group", id] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["cases"] });
  };

  if (isLoading) return <PageSkeleton />;
  if (error || !g) return <ErrorState message={error?.message ?? "Group not found."} onRetry={retryUnlessMissing(error, refetch)} />;

  const pending = g.ackRequests.filter((a) => a.status === "PENDING");
  const decided = g.ackRequests.filter((a) => a.status !== "PENDING");
  // One primary button per screen: acknowledging outranks sending a note.
  const ackIsPrimary = pending.length > 0 && g.can.decideAcks;

  return (
    <>
      <Link href="/coordination" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> All groups
      </Link>
      <header className="mb-6">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Linked case group</p>
        <h1 className="text-2xl font-semibold">{g.institution.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Permanent ID {g.institution.permanentId} · {g.institution.district}, {g.institution.state} · {g.cases.length} cases in{" "}
          {g.bureaus.length} bureaus
        </p>
      </header>

      {g.cases.some((c) => c.flags.includes("CONTRADICTION")) && (
        <section className="mb-6 flex items-start gap-2 rounded-card border border-danger/30 bg-danger-bg p-4 text-sm text-danger" role="alert">
          <Scale className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-semibold">Contradictory outcomes.</span> Linked cases in this group were closed with opposite
            results ({g.cases.filter((c) => c.flags.includes("CONTRADICTION")).map((c) => c.caseNo).join(", ")}). Review them together;
            reopen one if the outcomes cannot both stand.
          </span>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <LeadPanel g={g} onDone={refresh} />

          {(pending.length > 0 || decided.length > 0) && (
            <Card>
              <CardHeader><CardTitle>Acknowledgement requests</CardTitle></CardHeader>
              <CardBody className="space-y-3">
                {pending.length === 0 && <p className="text-sm text-muted">Nothing waiting.</p>}
                {pending.map((a) => (
                  <AckCard key={a.id} a={a} g={g} primary={ackIsPrimary} onDone={refresh} />
                ))}
                {decided.length > 0 && (
                  <ul className="space-y-1 border-t border-line pt-3 text-sm text-muted">
                    {decided.map((a) => (
                      <li key={a.id}>
                        {a.case.caseNo}: {a.action === "DISPOSE" ? "dispose" : "transfer"} ·{" "}
                        {a.status === "REJECTED" ? "not agreed" : a.status === "OVERRIDDEN" ? "acknowledged by senior management" : "acknowledged"} by{" "}
                        {a.decidedBy?.name} · {a.decidedAt && formatDateTime(a.decidedAt)}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          <Card className="overflow-hidden">
            <CardHeader><CardTitle>Cases in this group</CardTitle></CardHeader>
            <ul className="divide-y divide-line">
              {g.cases.map((c) => {
                const lead = g.leadBureau?.id === c.bureau.id;
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
                    <span
                      className={cn(
                        "inline-flex w-24 items-center gap-1 text-xs font-medium",
                        lead ? "text-accent" : "text-muted",
                      )}
                    >
                      {lead ? <Crown className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
                      {lead ? "Lead" : "Observer"}
                    </span>
                    <Link href={`/cases/${c.id}`} className="font-medium text-accent hover:underline">{c.caseNo}</Link>
                    <span className="min-w-0 flex-1 truncate text-sm">{c.subject}</span>
                    <span className="text-xs text-muted" title={c.bureau.name}>{c.bureau.code} · {formatDate(c.receivedOn)}</span>
                    <StatusBadge status={c.status} />
                    {c.flags.filter((f) => !["LINKED", "OBSERVER"].includes(f)).map((f) => <FlagBadge key={f} flag={f} />)}
                  </li>
                );
              })}
            </ul>
          </Card>

          {g.can.sendNote && <NoteEditor g={g} primary={!ackIsPrimary} onSent={refresh} />}
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Coordination notes</CardTitle></CardHeader>
            <CardBody>
              {g.notes.length === 0 ? (
                <p className="text-sm text-muted">No notes yet.{g.can.sendNote && " Use the editor to send one; it starts pre-filled."}</p>
              ) : (
                <ul className="space-y-3">
                  {g.notes.map((n) => <NoteItem key={n.id} n={n} groupId={g.id} />)}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader><CardTitle>Group activity</CardTitle></CardHeader>
            <CardBody>
              <ol className="space-y-3 text-sm">
                {g.activity.map((e) => (
                  <li key={e.id}>
                    <p className="font-medium">
                      {ACTIVITY[e.type] ?? e.type}
                      {e.case && <span className="font-normal text-muted"> · {e.case.caseNo}</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {formatDateTime(e.at)} · {e.actor?.name ?? "System"}{e.bureau && ` · ${e.bureau.code}`}
                    </p>
                    {e.remarks && <p className="mt-0.5 text-xs">{e.remarks}</p>}
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </aside>
      </div>
    </>
  );
}

function LeadPanel({ g, onDone }: { g: Group; onDone: () => void }) {
  const [choice, setChoice] = useState(g.leadBureau?.id ?? "");
  useEffect(() => setChoice(g.leadBureau?.id ?? ""), [g.leadBureau?.id]);
  const act = useMutation({
    mutationFn: (kind: "propose" | "confirm") =>
      api(kind === "propose" ? `/groups/${g.id}/lead` : `/groups/${g.id}/lead/confirm`, {
        method: "POST",
        json: kind === "propose" ? { bureauId: choice } : { bureauId: choice || undefined },
      }),
    onSuccess: onDone,
  });
  const observers = g.bureaus.filter((b) => b.id !== g.leadBureau?.id);
  const overriding = g.leadBureau && choice && choice !== g.leadBureau.id;

  return (
    <Card>
      <CardBody className="space-y-4 py-5">
        <div className="flex flex-wrap items-start gap-6">
          <div>
            <p className="text-xs font-medium tracking-wide text-muted uppercase">Lead bureau</p>
            <p className="mt-1 flex items-center gap-2 text-lg font-semibold">
              <Crown className="size-4 text-accent" aria-hidden /> {g.leadBureau?.name ?? "Not decided"}
            </p>
            <p className="text-xs text-muted">
              {g.leadBureau
                ? g.leadConfirmed
                  ? `Confirmed by ${g.leadConfirmedBy?.name}`
                  : "Proposed. Waiting for senior management to confirm."
                : "An officer of a bureau involved proposes the lead."}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted uppercase">Observers</p>
            <p className="mt-1 text-sm">{observers.map((b) => b.name).join(", ") || "None"}</p>
            <p className="text-xs text-muted">Can add remarks and documents. Final actions wait for the lead.</p>
          </div>
        </div>

        {(g.can.proposeLead || g.can.confirmLead) && (
          <div className="flex flex-wrap items-end gap-2 border-t border-line pt-4">
            <div className="w-64">
              <Label htmlFor="lead">{g.can.confirmLead ? "Lead bureau" : "Propose a different lead"}</Label>
              <Select id="lead" value={choice} onChange={(e) => setChoice(e.target.value)}>
                <option value="">Choose…</option>
                {g.bureaus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </div>
            {g.can.proposeLead && (
              <Button onClick={() => act.mutate("propose")} disabled={!choice || choice === g.leadBureau?.id || act.isPending}>
                Propose as lead
              </Button>
            )}
            {g.can.confirmLead && (
              <Button onClick={() => act.mutate("confirm")} disabled={!choice || act.isPending || (g.leadConfirmed && !overriding)}>
                <ShieldCheck className="size-4" aria-hidden /> {overriding ? "Override and confirm" : "Confirm lead"}
              </Button>
            )}
            <FieldError>{act.error?.message}</FieldError>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function AckCard({ a, g, primary, onDone }: { a: Group["ackRequests"][number]; g: Group; primary: boolean; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [remarks, setRemarks] = useState("");
  const decide = useMutation({
    mutationFn: (kind: "approve" | "reject") =>
      api(`/ack-requests/${a.id}/${kind}`, { method: "POST", json: { remarks: remarks || undefined } }),
    onSuccess: () => {
      setRejecting(false);
      onDone();
    },
  });
  const toName = a.payload.toBureauId ? g.bureaus.find((b) => b.id === a.payload.toBureauId)?.name : null;
  const remarksError = decide.error instanceof ApiClientError ? decide.error.fields.remarks : undefined;

  return (
    <div className="rounded-lg border border-pending/30 bg-pending-bg p-4">
      <p className="flex items-center gap-2 font-medium">
        <Clock className="size-4 text-pending" aria-hidden />
        {a.case.bureau.name} asks to {a.action === "DISPOSE" ? "dispose" : `transfer`}{" "}
        <Link href={`/cases/${a.case.id}`} className="text-accent hover:underline">{a.case.caseNo}</Link>
        {toName && <> to {toName}</>}
      </p>
      <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-[130px_1fr]">
        {a.payload.outcome && (<><dt className="text-muted">Proposed outcome</dt><dd>{a.payload.outcome}</dd></>)}
        {a.payload.reason && (<><dt className="text-muted">Transfer reason</dt><dd>{a.payload.reason}</dd></>)}
        <dt className="text-muted">Why now</dt><dd>{a.payload.conflictReason}</dd>
        <dt className="text-muted">Asked by</dt><dd>{a.requestedBy.name} · {formatDateTime(a.createdAt)}</dd>
      </dl>
      {g.can.decideAcks ? (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button onClick={() => setRejecting(true)} disabled={decide.isPending}>
            <ShieldX className="size-4" aria-hidden /> Do not agree
          </Button>
          <Button variant={primary ? "primary" : "secondary"} onClick={() => decide.mutate("approve")} disabled={decide.isPending}>
            <CheckCircle2 className="size-4" aria-hidden /> {decide.isPending ? "Working…" : "Acknowledge"}
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted">Waiting for {g.leadBureau?.name} to acknowledge.</p>
      )}
      {!rejecting && <FieldError>{decide.error?.message}</FieldError>}

      {rejecting && (
        <Dialog
          open
          onClose={() => setRejecting(false)}
          title={`Do not agree to ${a.action === "DISPOSE" ? "dispose" : "transfer"} ${a.case.caseNo}?`}
          description={`The case stays open with ${a.case.bureau.name}. They see your reason and the case history records it.`}
        >
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); decide.mutate("reject"); }}>
            <div>
              <Label htmlFor={`rej-${a.id}`}>Reason</Label>
              <Textarea id={`rej-${a.id}`} rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} invalid={Boolean(remarksError)} required />
              <FieldError>{remarksError ?? decide.error?.message}</FieldError>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={decide.isPending}>Send reason</Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function NoteEditor({ g, primary, onSent }: { g: Group; primary: boolean; onSent: () => void }) {
  const [to, setTo] = useState("");
  const [body, setBody] = useState("");
  const [sent, setSent] = useState(false);
  const draft = useQuery({
    queryKey: ["note-draft", g.id, to],
    queryFn: () => api<{ toBureauId: string; body: string }>(`/groups/${g.id}/note-draft${to ? `?to=${to}` : ""}`),
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (draft.data) {
      setBody(draft.data.body);
      setTo(draft.data.toBureauId);
    }
  }, [draft.data]);

  const send = useMutation({
    mutationFn: () => api(`/groups/${g.id}/notes`, { method: "POST", json: { toBureauId: to, body } }),
    onSuccess: () => {
      setSent(true);
      onSent();
      setTimeout(() => setSent(false), 4000);
    },
  });
  const fields = send.error instanceof ApiClientError ? send.error.fields : {};
  const { data: me } = useMe();
  const recipients = g.bureaus.filter((b) => b.id !== me?.user.bureau?.id);

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><Mail className="size-4" aria-hidden /> Coordination note</CardTitle>
        <p className="text-xs text-muted">Pre-filled from this group. Edit anything before sending.</p>
      </CardHeader>
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-72">
            <Label htmlFor="to">To</Label>
            <Select id="to" value={to} onChange={(e) => setTo(e.target.value)} invalid={Boolean(fields.toBureauId)}>
              {recipients.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </div>
          <Button variant="ghost" onClick={() => draft.data && setBody(draft.data.body)} disabled={!draft.data}>
            <RotateCcw className="size-4" aria-hidden /> Reset to draft
          </Button>
        </div>
        {draft.error ? (
          <FieldError>{draft.error.message}</FieldError>
        ) : (
          <Textarea
            aria-label="Note text"
            rows={18}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="font-mono text-xs leading-relaxed"
            invalid={Boolean(fields.body)}
          />
        )}
        <FieldError>{fields.body ?? (send.error && !fields.toBureauId ? send.error.message : fields.toBureauId)}</FieldError>
        <div className="flex items-center justify-end gap-3">
          {sent && (
            <span className="flex items-center gap-1.5 text-sm text-disposed">
              <CheckCircle2 className="size-4" aria-hidden /> Sent. It now shows under Coordination notes.
            </span>
          )}
          <Button variant={primary ? "primary" : "secondary"} onClick={() => send.mutate()} disabled={send.isPending || !to || body.trim().length < 20}>
            <Send className="size-4" aria-hidden /> {send.isPending ? "Sending…" : "Send note"}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function NoteItem({ n, groupId }: { n: Group["notes"][number]; groupId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-lg border border-line p-3">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <span title={n.fromBureau.name}>{n.fromBureau.code}</span>
        <ArrowRight className="size-3.5 text-muted" aria-hidden />
        <span title={n.toBureau.name}>{n.toBureau.code}</span>
      </p>
      <p className="text-xs text-muted">{n.sentBy.name} · {formatDateTime(n.sentAt)}</p>
      <div className="mt-2 flex gap-3 text-xs">
        <button className="text-accent hover:underline" onClick={() => setOpen((o) => !o)}>{open ? "Hide" : "Read"}</button>
        <a href={`/api/v1/groups/${groupId}/notes/${n.id}/pdf`} className="inline-flex items-center gap-1 text-accent hover:underline">
          <Download className="size-3" aria-hidden /> PDF
        </a>
      </div>
      {open && <pre className="mt-2 max-h-80 overflow-auto rounded bg-page p-2 font-sans text-xs whitespace-pre-wrap">{n.body}</pre>}
    </li>
  );
}
