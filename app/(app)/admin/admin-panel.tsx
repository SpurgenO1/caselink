"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, Lock, Play, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { AuditVerify } from "@/components/admin/audit-verify";
import { KeywordsForm, ThresholdsForm } from "@/components/admin/settings-forms";
import { UsersTable } from "@/components/admin/users-table";
import { useMe } from "@/components/layout/use-me";
import { useLookups } from "@/components/hooks/use-lookups";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/fields";
import { FieldError, Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { categories, type EscalationStep } from "@/lib/schemas";
import { cn, formatDate, formatDateTime } from "@/lib/utils";

const TABS = ["Demo clock", "SLA rules", "Thresholds", "Keywords", "Users", "Audit"] as const;

export function AdminPanel() {
  const { data: me } = useMe();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Demo clock");

  if (me && me.user.role !== "ADMIN") {
    return (
      <>
        <PageHeader eyebrow="System settings" title="Admin" />
        <Card>
          <EmptyState icon={Lock} title="Admins only">Settings, SLA rules, users and the demo clock are managed by the system administrator.</EmptyState>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow="System settings" title="Admin" description="Every rule CaseLink uses lives here, not in code. Every change is recorded in the audit log." />
      <div className="mb-6 flex flex-wrap gap-1 border-b border-line" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === t ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-ink")}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Demo clock" && <DemoClock />}
      {tab === "SLA rules" && <SlaRules />}
      {tab === "Thresholds" && <ThresholdsForm />}
      {tab === "Keywords" && <KeywordsForm />}
      {tab === "Users" && <UsersTable />}
      {tab === "Audit" && <AuditVerify />}
    </>
  );
}

type CheckSummary = { openCases: number; raised: number; reopened: number; resolved: number; flagsChanged: number; bridgeSuggestions: number };
type Clock = { now: string; offsetDays: number; lastSlaRunAt: string | null };

function DemoClock() {
  const qc = useQueryClient();
  const clock = useQuery({ queryKey: ["admin-clock"], queryFn: () => api<Clock>("/admin/clock") });
  const [result, setResult] = useState<{ label: string; check: CheckSummary } | null>(null);

  const refreshAll = () => {
    for (const k of ["admin-clock", "me", "alerts", "cases", "case", "group", "groups", "suggestions"]) qc.invalidateQueries({ queryKey: [k] });
  };
  const move = useMutation({
    mutationFn: (days: number | "reset") =>
      days === "reset"
        ? api<Clock & { check: CheckSummary }>("/admin/clock/reset", { method: "POST" })
        : api<Clock & { check: CheckSummary }>("/admin/clock/advance", { method: "POST", json: { days } }),
    onSuccess: (res, days) => {
      setResult({ label: days === "reset" ? "Clock reset to today" : `Moved forward ${days} day${days === 1 ? "" : "s"}`, check: res.check });
      refreshAll();
    },
  });
  const check = useMutation({
    mutationFn: () => api<CheckSummary>("/admin/sla-check", { method: "POST" }),
    onSuccess: (res) => {
      setResult({ label: "SLA check finished", check: res });
      refreshAll();
    },
  });
  const busy = move.isPending || check.isPending;
  const c = clock.data;
  const moved = (c?.offsetDays ?? 0) !== 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <Card>
        <CardBody className="space-y-6 py-6">
          <div className="flex flex-wrap items-center gap-4">
            <span className={cn("flex size-14 items-center justify-center rounded-full", moved ? "bg-pending-bg text-pending" : "bg-accent-soft text-accent")}>
              <CalendarClock className="size-7" aria-hidden />
            </span>
            <div>
              <p className="text-xs font-medium tracking-wide text-muted uppercase">{moved ? "Simulated date" : "System date"}</p>
              <p className="text-2xl font-semibold">{c ? formatDate(c.now) : "…"}</p>
              <p className="text-sm text-muted">
                {moved ? `${c!.offsetDays > 0 ? "+" : ""}${c!.offsetDays} days from real time. The date pill in the top bar is amber so everyone can see it.` : "Real time. Nothing has been moved."}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Move the whole system forward</p>
            <div className="flex flex-wrap gap-2">
              {[1, 7, 30].map((d) => (
                <Button key={d} onClick={() => move.mutate(d)} disabled={busy}>+{d} day{d === 1 ? "" : "s"}</Button>
              ))}
              <Button variant="ghost" onClick={() => move.mutate("reset")} disabled={busy || !moved}>
                <RotateCcw className="size-4" aria-hidden /> Reset to today
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted">Every move runs the SLA check straight away, so deadline alerts appear (or clear) at once.</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <Button variant="primary" onClick={() => check.mutate()} disabled={busy}>
              <Play className="size-4" aria-hidden /> {check.isPending ? "Running…" : "Run SLA check now"}
            </Button>
            <p className="text-sm text-muted">
              Last run: {c?.lastSlaRunAt ? formatDateTime(c.lastSlaRunAt) : "never"}. In production it also runs every hour.
            </p>
          </div>
          <FieldError>{move.error?.message ?? check.error?.message}</FieldError>
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle>Last result</CardTitle></CardHeader>
        <CardBody>
          {result ? (
            <>
              <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-disposed">
                <CheckCircle2 className="size-4" aria-hidden /> {result.label}
              </p>
              <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
                <dt className="text-muted">Open cases checked</dt><dd className="tabular-nums">{result.check.openCases}</dd>
                <dt className="text-muted">New alerts</dt><dd className="tabular-nums">{result.check.raised + result.check.reopened}</dd>
                <dt className="text-muted">Alerts cleared</dt><dd className="tabular-nums">{result.check.resolved}</dd>
                <dt className="text-muted">Cases with changed flags</dt><dd className="tabular-nums">{result.check.flagsChanged}</dd>
                <dt className="text-muted">New bridge suggestions</dt><dd className="tabular-nums">{result.check.bridgeSuggestions}</dd>
              </dl>
            </>
          ) : (
            <p className="text-sm text-muted">Move the clock or run the check to see what changed.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

type Rule = {
  id?: string;
  bureauId: string;
  category: string | null;
  dueDays: number;
  warnBeforeDays: number;
  escalation: EscalationStep[];
  bureau?: { code: string; name: string };
};
const LEVELS: EscalationStep["to"][] = ["assigned officer", "bureau head", "senior management"];

function SlaRules() {
  const qc = useQueryClient();
  const { data: lookups } = useLookups();
  const rules = useQuery({ queryKey: ["sla-rules"], queryFn: () => api<Rule[]>("/admin/sla-rules") });
  const [draft, setDraft] = useState<Rule[]>([]);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (rules.data) setDraft(rules.data.map((r) => ({ ...r, escalation: [...r.escalation] })));
  }, [rules.data]);

  const save = useMutation({
    mutationFn: () =>
      api<Rule[]>("/admin/sla-rules", {
        method: "PUT",
        json: { rules: draft.map(({ id, bureauId, category, dueDays, warnBeforeDays, escalation }) => ({ id, bureauId, category, dueDays, warnBeforeDays, escalation })) },
      }),
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      qc.invalidateQueries({ queryKey: ["sla-rules"] });
    },
  });

  const update = (i: number, patch: Partial<Rule>) => setDraft((d) => d.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const bureauName = (id: string) => lookups?.bureaus.find((b) => b.id === id)?.name ?? "";
  const [newRule, setNewRule] = useState({ bureauId: "", category: "" });

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>SLA rules</CardTitle>
        <p className="text-xs text-muted">Changes apply to cases registered from now on. A rule without a category is the bureau&apos;s default.</p>
      </CardHeader>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-page text-xs text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Bureau</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Days to dispose</th>
              <th className="px-4 py-3 font-medium">Remind before (days)</th>
              <th className="px-4 py-3 font-medium">Escalation after the SLA date</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {draft.map((r, i) => (
              <tr key={r.id ?? `new-${i}`} className="align-top">
                <td className="px-4 py-3">{bureauName(r.bureauId)}</td>
                <td className="px-4 py-3">{r.category ?? <span className="text-muted">Default</span>}</td>
                <td className="px-4 py-3">
                  <Input type="number" min={1} max={365} className="h-8 w-20" value={r.dueDays} onChange={(e) => update(i, { dueDays: Number(e.target.value) })} aria-label="Days to dispose" />
                </td>
                <td className="px-4 py-3">
                  <Input type="number" min={0} max={60} className="h-8 w-20" value={r.warnBeforeDays} onChange={(e) => update(i, { warnBeforeDays: Number(e.target.value) })} aria-label="Remind before" />
                </td>
                <td className="px-4 py-3">
                  <ul className="space-y-1.5">
                    {r.escalation.map((step, k) => (
                      <li key={k} className="flex items-center gap-2">
                        <span className="text-xs text-muted">after</span>
                        <Input type="number" min={0} max={90} className="h-8 w-16" value={step.afterDays} aria-label="After days"
                          onChange={(e) => update(i, { escalation: r.escalation.map((s, m) => (m === k ? { ...s, afterDays: Number(e.target.value) } : s)) })} />
                        <span className="text-xs text-muted">days →</span>
                        <Select className="h-8 w-44" value={step.to} aria-label="Escalate to"
                          onChange={(e) => update(i, { escalation: r.escalation.map((s, m) => (m === k ? { ...s, to: e.target.value as EscalationStep["to"] } : s)) })}>
                          {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                        </Select>
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="px-4 py-3 text-right">
                  {!r.id && (
                    <button onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} className="rounded p-1.5 text-muted hover:bg-page" aria-label="Remove new rule">
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CardBody className="flex flex-wrap items-end justify-between gap-4 border-t border-line">
        <div className="flex flex-wrap items-end gap-2">
          <Select className="h-9 w-56" value={newRule.bureauId} onChange={(e) => setNewRule((n) => ({ ...n, bureauId: e.target.value }))} aria-label="Bureau for new rule">
            <option value="">Bureau…</option>
            {lookups?.bureaus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
          <Select className="h-9 w-48" value={newRule.category} onChange={(e) => setNewRule((n) => ({ ...n, category: e.target.value }))} aria-label="Category for new rule">
            <option value="">Category…</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          <Button
            disabled={!newRule.bureauId || !newRule.category || draft.some((r) => r.bureauId === newRule.bureauId && r.category === newRule.category)}
            onClick={() => {
              const base = draft.find((r) => r.bureauId === newRule.bureauId && r.category === null);
              setDraft((d) => [...d, { bureauId: newRule.bureauId, category: newRule.category, dueDays: base?.dueDays ?? 30, warnBeforeDays: base?.warnBeforeDays ?? 5, escalation: base ? [...base.escalation] : [{ afterDays: 0, to: "assigned officer" }] }]);
              setNewRule({ bureauId: "", category: "" });
            }}
          >
            <Plus className="size-4" aria-hidden /> Add category rule
          </Button>
        </div>
        <div className="flex items-center gap-3">
          {saved && <span className="flex items-center gap-1.5 text-sm text-disposed"><CheckCircle2 className="size-4" aria-hidden /> Saved</span>}
          <FieldError>{save.error?.message}</FieldError>
          <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending || !draft.length}>
            <Save className="size-4" aria-hidden /> {save.isPending ? "Saving…" : "Save rules"}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
