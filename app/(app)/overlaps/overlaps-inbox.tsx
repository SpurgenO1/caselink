"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, GitMerge, Unlink } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/cases/status-badge";
import { ConfidenceMeter } from "@/components/overlaps/confidence-meter";
import { WhyList, type Reason } from "@/components/overlaps/why-list";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FieldError } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import type { CaseStatus, SuggestionType } from "@/lib/schemas";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

type CaseSide = {
  id: string;
  caseNo: string;
  status: CaseStatus;
  rawInstitutionName: string;
  subject: string;
  receivedOn: string;
  category: string;
  bureau: { code: string; name: string };
  assignedTo: { name: string } | null;
  fingerprint: { issueType: string; course: string | null; amount: number | null; remedy: string | null; year: number | null } | null;
};
type Suggestion = {
  id: string;
  type: SuggestionType;
  confidence: number;
  reasons: Reason[];
  status: "PENDING" | "LINKED" | "NOT_RELATED";
  decidedAt: string | null;
  decidedBy: { name: string } | null;
  createdAt: string;
  institution: { id: string; name: string; permanentId: string; district: string | null } | null;
  caseA: CaseSide;
  caseB: CaseSide | null;
  canDecide: boolean;
};
type Inbox = { counts: Partial<Record<SuggestionType, number>>; rows: Suggestion[] };

const TYPE_TITLE: Record<SuggestionType, string> = {
  OVERLAP: "Potential overlapping cases – coordination required",
  DUPLICATE: "Possible duplicate",
  BRIDGE: "Systemic issue – open a Regulation Bureau case?",
  FALSE_CLOSURE: "Doubtful closure",
};
const TYPE_FILTERS: { value: SuggestionType | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "OVERLAP", label: "Overlaps" },
  { value: "DUPLICATE", label: "Duplicates" },
  { value: "BRIDGE", label: "Bridge" },
  { value: "FALSE_CLOSURE", label: "False closure" },
];
const STATUS_TABS = [
  { value: "PENDING", label: "Waiting for a decision" },
  { value: "LINKED", label: "Linked" },
  { value: "NOT_RELATED", label: "Not related" },
] as const;

export function OverlapsInbox() {
  const [status, setStatus] = useState<(typeof STATUS_TABS)[number]["value"]>("PENDING");
  const [type, setType] = useState<SuggestionType | "">("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["suggestions", status, type],
    queryFn: () => api<Inbox>(`/suggestions?status=${status}${type ? `&type=${type}` : ""}`),
    refetchInterval: 30_000,
  });
  const total = Object.values(data?.counts ?? {}).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Overlaps"
        description="Cases that may be about the same institution or issue. Officers decide; nothing is linked automatically."
      />

      <div className="mb-4 flex flex-wrap gap-1 border-b border-line" role="tablist">
        {STATUS_TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={status === t.value}
            onClick={() => setStatus(t.value)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              status === t.value ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {TYPE_FILTERS.map((f) => {
          const n = f.value ? (data?.counts[f.value] ?? 0) : total;
          return (
            <button
              key={f.value}
              onClick={() => setType(f.value)}
              aria-pressed={type === f.value}
              className={cn(
                "h-8 rounded-full border px-3 text-xs",
                type === f.value ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface hover:border-accent",
              )}
            >
              {f.label} <span className="tabular-nums">({n})</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <p className="text-danger">{error.message}</p>
      ) : isLoading ? (
        <p className="text-muted">Loading…</p>
      ) : !data?.rows.length ? (
        <Card>
          <EmptyState icon={GitMerge} title={status === "PENDING" ? "No overlaps right now" : "Nothing here yet"}>
            {status === "PENDING" ? "New cases are checked automatically when they are saved." : "Decisions you and other officers make show here."}
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-4">
          {data.rows.map((s) => <SuggestionCard key={s.id} s={s} />)}
        </div>
      )}
    </>
  );
}

function SuggestionCard({ s }: { s: Suggestion }) {
  const qc = useQueryClient();
  const [done, setDone] = useState<string | null>(null);
  const decide = useMutation({
    mutationFn: (action: "link" | "dismiss") =>
      api<{ aliasesSaved?: string[] }>(`/suggestions/${s.id}/${action}`, { method: "POST", json: {} }),
    onSuccess: (res, action) => {
      setDone(
        action === "link"
          ? `Linked.${res.aliasesSaved?.length ? ` Spelling “${res.aliasesSaved.join("”, “")}” saved for future matches.` : ""}`
          : "Marked not related. This pair will not be suggested again.",
      );
      setTimeout(() => {
        qc.invalidateQueries({ queryKey: ["suggestions"] });
        qc.invalidateQueries({ queryKey: ["me"] });
      }, 1500);
    },
  });
  const overlap = s.type === "OVERLAP";

  return (
    <Card className={cn("overflow-hidden", overlap && s.status === "PENDING" && "border-overlap/40")}>
      <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4", overlap ? "border-overlap/20 bg-overlap-bg" : "border-line bg-page")}>
        <div>
          <p className={cn("flex items-center gap-2 font-semibold", overlap && "text-overlap")}>
            <GitMerge className="size-4" aria-hidden /> {TYPE_TITLE[s.type]}
          </p>
          {s.institution && (
            <p className="mt-0.5 text-sm">
              <Link href={`/institutions/${s.institution.id}`} className="text-accent hover:underline">{s.institution.name}</Link>
              <span className="text-muted"> · {s.institution.permanentId}</span>
            </p>
          )}
        </div>
        <ConfidenceMeter value={s.confidence} className="w-40" />
      </div>

      <div className="grid gap-px bg-line md:grid-cols-2">
        <CaseColumn c={s.caseA} label="New case" />
        {s.caseB ? <CaseColumn c={s.caseB} label="Existing case" /> : <div className="bg-surface p-5 text-sm text-muted">No second case.</div>}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 px-5 py-4">
        <WhyList reasons={s.reasons} className="min-w-0 flex-1" />
        {s.status === "PENDING" ? (
          done ? (
            <p className="flex items-center gap-1.5 text-sm font-medium text-disposed">
              <CheckCircle2 className="size-4" aria-hidden /> {done}
            </p>
          ) : s.canDecide ? (
            <div className="flex flex-col items-end gap-1">
              <div className="flex gap-2">
                <Button onClick={() => decide.mutate("dismiss")} disabled={decide.isPending}>
                  <Unlink className="size-4" aria-hidden /> Not related
                </Button>
                <Button variant="primary" onClick={() => decide.mutate("link")} disabled={decide.isPending}>
                  <GitMerge className="size-4" aria-hidden /> Link cases
                </Button>
              </div>
              <FieldError>{decide.error?.message}</FieldError>
            </div>
          ) : (
            <p className="max-w-56 text-right text-xs text-muted">Only the bureaus involved or senior management can decide.</p>
          )
        ) : (
          <p className="text-xs text-muted">
            {s.status === "LINKED" ? "Linked" : "Marked not related"} by {s.decidedBy?.name} · {s.decidedAt && formatDateTime(s.decidedAt)}
          </p>
        )}
      </div>
    </Card>
  );
}

function CaseColumn({ c, label }: { c: CaseSide; label: string }) {
  const f = c.fingerprint;
  return (
    <div className="bg-surface p-5">
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <Link href={`/cases/${c.id}`} className="font-semibold text-accent hover:underline">{c.caseNo}</Link>
        <StatusBadge status={c.status} />
      </div>
      <p className="mt-1 text-sm">{c.subject}</p>
      <dl className="mt-3 grid grid-cols-[96px_1fr] gap-y-1 text-sm">
        <dt className="text-muted">Bureau</dt><dd>{c.bureau.name}</dd>
        <dt className="text-muted">Written as</dt><dd>“{c.rawInstitutionName}”</dd>
        <dt className="text-muted">Received</dt><dd>{formatDate(c.receivedOn)}</dd>
        <dt className="text-muted">Officer</dt><dd>{c.assignedTo?.name ?? "Not assigned"}</dd>
        <dt className="text-muted">Fingerprint</dt>
        <dd className="capitalize">
          {f ? [f.issueType, f.course, f.amount ? `₹${f.amount.toLocaleString("en-IN")}` : null, f.remedy].filter(Boolean).join(" · ") : "—"}
        </dd>
      </dl>
    </div>
  );
}
