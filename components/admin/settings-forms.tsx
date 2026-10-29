"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/fields";
import { FieldError, Input, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import type { SettingValue } from "@/lib/schemas";

// Admin > Thresholds and Admin > Keywords. Every rule the engines use lives in the settings table
// (rule 7), so this is the only place they change. Saves are logged with before and after values.

type Settings = { matching: SettingValue<"matching">; detection: SettingValue<"detection">; fingerprint: SettingValue<"fingerprint"> };

function useSettings() {
  return useQuery({ queryKey: ["admin-settings"], queryFn: () => api<Settings>("/admin/settings") });
}

function useSave() {
  const qc = useQueryClient();
  const [saved, setSaved] = useState(false);
  const m = useMutation({
    mutationFn: (body: Partial<Settings>) => api<Settings>("/admin/settings", { method: "PUT", json: body }),
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      qc.invalidateQueries({ queryKey: ["admin-settings"] });
      qc.invalidateQueries({ queryKey: ["lookups"] });
    },
  });
  return { ...m, saved };
}

function NumberField({ label, value, onChange, step = 1, hint }: { label: string; value: number; onChange: (v: number) => void; step?: number; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm">{label}</span>
      <Input type="number" step={step} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(Number(e.target.value))} className="h-9" />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

function SaveBar({ onSave, pending, saved, error }: { onSave: () => void; pending: boolean; saved: boolean; error: Error | null }) {
  const fields = error instanceof ApiClientError ? Object.entries(error.fields).map(([k, v]) => `${k}: ${v}`).join("; ") : "";
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <FieldError>{error ? fields || error.message : undefined}</FieldError>
      {saved && <span className="flex items-center gap-1.5 text-sm text-disposed"><CheckCircle2 className="size-4" aria-hidden /> Saved</span>}
      <Button variant="primary" onClick={onSave} disabled={pending}>
        <Save className="size-4" aria-hidden /> {pending ? "Saving…" : "Save"}
      </Button>
    </div>
  );
}

export function ThresholdsForm() {
  const { data } = useSettings();
  const save = useSave();
  const [m, setM] = useState<Settings["matching"] | null>(null);
  const [d, setD] = useState<Settings["detection"] | null>(null);
  useEffect(() => {
    if (data) {
      setM(data.matching);
      setD(data.detection);
    }
  }, [data]);
  if (!m || !d) return <p className="text-muted">Loading…</p>;

  const w = (k: keyof typeof m.weights) => (v: number) => setM({ ...m, weights: { ...m.weights, [k]: v } });
  const dd = (k: keyof typeof d) => (v: number) => setD({ ...d, [k]: v });
  const rw = (k: keyof typeof d.relationWeights) => (v: number) => setD({ ...d, relationWeights: { ...d.relationWeights, [k]: v } });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Institution matching</CardTitle>
          <p className="text-xs text-muted">Score = name similarity × name weight + points for each matching clue, capped at 100.</p>
        </CardHeader>
        <CardBody className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <NumberField label="Name weight" value={m.weights.nameSimilarity} onChange={w("nameSimilarity")} />
          <NumberField label="Same pincode +" value={m.weights.pincode} onChange={w("pincode")} />
          <NumberField label="Same district +" value={m.weights.district} onChange={w("district")} />
          <NumberField label="Same email domain +" value={m.weights.emailDomain} onChange={w("emailDomain")} />
          <NumberField label="Same phone +" value={m.weights.phone} onChange={w("phone")} />
          <NumberField label="High confidence from" value={m.confidence.high} onChange={(v) => setM({ ...m, confidence: { ...m.confidence, high: v } })} />
          <NumberField label="Medium from (lower is hidden)" value={m.confidence.medium} onChange={(v) => setM({ ...m, confidence: { ...m.confidence, medium: v } })} />
          <NumberField label="Fuzzy search threshold" step={0.05} value={m.trgmThreshold} onChange={(v) => setM({ ...m, trgmThreshold: v })} hint="pg_trgm similarity, 0–1" />
          <NumberField label="Candidates shown" value={m.candidateLimit} onChange={(v) => setM({ ...m, candidateLimit: v })} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle>Overlaps, duplicates and coordination</CardTitle></CardHeader>
        <CardBody className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
          <NumberField label="Duplicate window (days)" value={d.duplicateWindowDays} onChange={dd("duplicateWindowDays")} />
          <NumberField label="Suggestions per new case" value={d.maxSuggestionsPerCase} onChange={dd("maxSuggestionsPerCase")} />
          <NumberField label="Same institution (points)" value={d.relationWeights.sameInstitution} onChange={rw("sameInstitution")} />
          <NumberField label="Same issue (points)" value={d.relationWeights.sameIssue} onChange={rw("sameIssue")} />
          <NumberField label="Within 30 days (points)" value={d.relationWeights.within30Days} onChange={rw("within30Days")} />
          <NumberField label="Same course or amount (points)" value={d.relationWeights.sameCourseOrAmount} onChange={rw("sameCourseOrAmount")} />
          <NumberField label="Bridge: complaints needed" value={d.bridgeMinComplaints} onChange={dd("bridgeMinComplaints")} />
          <NumberField label="Bridge: window (days)" value={d.bridgeWindowDays} onChange={dd("bridgeWindowDays")} />
          <NumberField label="False closure window (days)" value={d.falseClosureDays} onChange={dd("falseClosureDays")} />
          <NumberField label="Orphan transfer after (days)" value={d.orphanDays} onChange={dd("orphanDays")} />
          <NumberField label="Ping-pong at transfers" value={d.pingPongTransfers} onChange={dd("pingPongTransfers")} />
          <NumberField label="Assigned, no action (days)" value={d.staleAssignedDays} onChange={dd("staleAssignedDays")} />
          <NumberField label="Institution reply due (days)" value={d.replyDueDays} onChange={dd("replyDueDays")} />
          <NumberField label="Acknowledgement escalates after (days)" value={d.staleAckDays} onChange={dd("staleAckDays")} />
          <label className="block">
            <span className="mb-1 block text-sm">Bridge: from bureau code</span>
            <Input className="h-9" value={d.bridgeSourceBureau} onChange={(e) => setD({ ...d, bridgeSourceBureau: e.target.value.toUpperCase() })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm">Regulatory bureau code</span>
            <Input className="h-9" value={d.regulatoryBureau} onChange={(e) => setD({ ...d, regulatoryBureau: e.target.value.toUpperCase() })} />
          </label>
        </CardBody>
      </Card>

      <SaveBar onSave={() => save.mutate({ matching: m, detection: d })} pending={save.isPending} saved={save.saved} error={save.error} />
    </div>
  );
}

const toList = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const fromList = (xs: string[]) => xs.join(", ");

export function KeywordsForm() {
  const { data } = useSettings();
  const save = useSave();
  const [fp, setFp] = useState<Settings["fingerprint"] | null>(null);
  const [m, setM] = useState<Settings["matching"] | null>(null);
  useEffect(() => {
    if (data) {
      setFp(data.fingerprint);
      setM(data.matching);
    }
  }, [data]);
  if (!fp || !m) return <p className="text-muted">Loading…</p>;

  const abbreviations = Object.entries(m.abbreviations).map(([k, v]) => `${k} = ${v}`).join("\n");

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Issue keywords</CardTitle>
          <p className="text-xs text-muted">Comma-separated. The issue with the most hits wins; urgent issues win ties.</p>
        </CardHeader>
        <CardBody className="grid gap-4 md:grid-cols-2">
          {Object.entries(fp.issueKeywords).map(([issue, words]) => (
            <div key={issue}>
              <Label className="capitalize">{issue}{fp.urgentIssues.includes(issue) && <span className="ml-1 text-xs text-danger">(urgent)</span>}</Label>
              <Textarea rows={2} className="min-h-0" value={fromList(words)}
                onChange={(e) => setFp({ ...fp, issueKeywords: { ...fp.issueKeywords, [issue]: toList(e.target.value) } })} />
            </div>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle>Courses, branches and remedies</CardTitle></CardHeader>
        <CardBody className="grid gap-4 md:grid-cols-2">
          <div>
            <Label>Courses</Label>
            <Textarea rows={2} className="min-h-0" value={fromList(fp.courses)} onChange={(e) => setFp({ ...fp, courses: toList(e.target.value) })} />
          </div>
          <div>
            <Label>Branches</Label>
            <Textarea rows={2} className="min-h-0" value={fromList(fp.branches)} onChange={(e) => setFp({ ...fp, branches: toList(e.target.value) })} />
          </div>
          <div>
            <Label>Urgent issues</Label>
            <Textarea rows={2} className="min-h-0" value={fromList(fp.urgentIssues)} onChange={(e) => setFp({ ...fp, urgentIssues: toList(e.target.value) })} />
          </div>
          {Object.entries(fp.remedyKeywords).map(([remedy, words]) => (
            <div key={remedy}>
              <Label className="capitalize">Remedy: {remedy}</Label>
              <Textarea rows={2} className="min-h-0" value={fromList(words)}
                onChange={(e) => setFp({ ...fp, remedyKeywords: { ...fp.remedyKeywords, [remedy]: toList(e.target.value) } })} />
            </div>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle>Name normalising</CardTitle></CardHeader>
        <CardBody className="grid gap-4 md:grid-cols-2">
          <div>
            <Label>Short forms (one per line: short = long)</Label>
            <Textarea
              rows={8}
              className="font-mono text-xs"
              defaultValue={abbreviations}
              onBlur={(e) => {
                const pairs = e.target.value
                  .split("\n")
                  .map((l) => l.split("=").map((x) => x.trim().toLowerCase()))
                  .filter(([k, v]) => k && v);
                setM({ ...m, abbreviations: Object.fromEntries(pairs) });
              }}
            />
          </div>
          <div>
            <Label>Filler words dropped</Label>
            <Textarea rows={2} className="min-h-0" value={fromList(m.fillerWords)} onChange={(e) => setM({ ...m, fillerWords: toList(e.target.value).map((x) => x.toLowerCase()) })} />
            <p className="mt-2 text-xs text-muted">
              Changing these does not re-normalise names already stored. Re-run the seed (or re-save institutions) to apply them to existing records.
            </p>
          </div>
        </CardBody>
      </Card>

      <SaveBar onSave={() => save.mutate({ fingerprint: fp, matching: m })} pending={save.isPending} saved={save.saved} error={save.error} />
    </div>
  );
}
