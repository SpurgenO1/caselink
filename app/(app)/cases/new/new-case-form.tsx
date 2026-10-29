"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, ChevronLeft, GitMerge, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { useMe } from "@/components/layout/use-me";
import { useLookups } from "@/components/hooks/use-lookups";
import { StatusBadge } from "@/components/cases/status-badge";
import { ConfidenceMeter } from "@/components/overlaps/confidence-meter";
import { MatchCard, type MatchCandidate } from "@/components/overlaps/match-card";
import { WhyList, type Reason } from "@/components/overlaps/why-list";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/fields";
import { FieldError, Input, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import { OFFICER_ROLES, type CaseStatus } from "@/lib/schemas";
import { cn, formatDate, isoDateIST } from "@/lib/utils";

type Fingerprint = { issueType: string; year: number | null; course: string | null; amount: number | null; remedy: string | null };
type Relation = {
  type: "OVERLAP" | "DUPLICATE";
  other: { id: string; caseNo: string; status: CaseStatus; bureau: { code: string; name: string } };
  confidence: number;
  reasons: Reason[];
};
type Preview = { fingerprint: Fingerprint & { urgent: boolean }; candidates: MatchCandidate[]; relations: Relation[]; genuineness: string[] };

const STEPS = ["Institution", "Complaint details", "Review and save"];

/** Waits until the value stops changing for `ms` before returning it. Compares by content. */
function useDebounced<T>(value: T, ms = 300): T {
  const key = JSON.stringify(value);
  const [settled, setSettled] = useState(key);
  useEffect(() => {
    const t = setTimeout(() => setSettled(key), ms);
    return () => clearTimeout(t);
  }, [key, ms]);
  return useMemo(() => JSON.parse(settled) as T, [settled]);
}

export function NewCaseForm() {
  const router = useRouter();
  const { data: me } = useMe();
  const { data: lookups } = useLookups();
  const [step, setStep] = useState(0);
  const [raw, setRaw] = useState("");
  const [clues, setClues] = useState({ pincode: "", district: "" });
  const [picked, setPicked] = useState<MatchCandidate | null>(null);
  const [noMatch, setNoMatch] = useState(false);
  const [form, setForm] = useState({ receivedOn: "", source: "", category: "", subject: "", description: "", bureauId: "" });
  const [fp, setFp] = useState<Fingerprint | null>(null);
  const [fpEdited, setFpEdited] = useState(false);
  const [stepError, setStepError] = useState<Record<string, string>>({});

  useEffect(() => {
    if (me && !form.receivedOn) setForm((f) => ({ ...f, receivedOn: isoDateIST(me.clock.now) }));
  }, [me, form.receivedOn]);

  // Step 1: live "Did you mean…" (300 ms debounce).
  const matchKey = useDebounced({ name: raw.trim(), ...clues });
  const pincodeOk = !matchKey.pincode || /^[1-9]\d{5}$/.test(matchKey.pincode);
  const matches = useQuery({
    queryKey: ["institution-match", matchKey],
    queryFn: () => {
      const q = new URLSearchParams({ name: matchKey.name });
      if (matchKey.pincode) q.set("pincode", matchKey.pincode);
      if (matchKey.district) q.set("district", matchKey.district);
      return api<MatchCandidate[]>(`/institutions/match?${q}`);
    },
    enabled: matchKey.name.length >= 3 && pincodeOk,
  });

  // Step 2: fingerprint chips filled from the text; step 3: overlap check. Both are dry runs.
  const choosesBureau = me ? !OFFICER_ROLES.includes(me.user.role) : false;
  const previewBody = useDebounced(
    {
      rawInstitutionName: raw.trim(),
      institutionId: picked?.institution.id,
      description: form.description,
      category: form.category || undefined,
      receivedOn: form.receivedOn || undefined,
      bureauId: form.bureauId || undefined,
      pincode: pincodeOk ? clues.pincode || undefined : undefined,
      district: clues.district || undefined,
      fingerprint: step === 2 && fp ? fp : undefined,
    },
    500,
  );
  const preview = useQuery({
    queryKey: ["case-preview", previewBody],
    queryFn: () => api<Preview>("/cases/preview", { method: "POST", json: previewBody }),
    enabled: step >= 1 && previewBody.rawInstitutionName.length >= 3,
  });
  useEffect(() => {
    if (preview.data && !fpEdited) {
      const { urgent: _urgent, ...rest } = preview.data.fingerprint;
      void _urgent;
      setFp(rest);
    }
  }, [preview.data, fpEdited]);

  const save = useMutation({
    mutationFn: () =>
      api<{ id: string; caseNo: string }>("/cases", {
        method: "POST",
        json: {
          ...form,
          bureauId: form.bureauId || undefined,
          rawInstitutionName: raw.trim(),
          institutionId: picked?.institution.id,
          pincode: clues.pincode || undefined,
          district: clues.district || undefined,
          fingerprint: fp ?? undefined,
        },
      }),
    onSuccess: (c) => router.push(`/cases/${c.id}`),
  });
  const serverFields = save.error instanceof ApiClientError ? save.error.fields : {};
  const errs = { ...stepError, ...serverFields };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const setFpField = <K extends keyof Fingerprint>(k: K, v: Fingerprint[K]) => {
    setFpEdited(true);
    setFp((f) => (f ? { ...f, [k]: v } : f));
  };

  const next = () => {
    const e: Record<string, string> = {};
    if (step === 0) {
      if (raw.trim().length < 3) e.rawInstitutionName = "Enter the institution name as written in the complaint";
      else if (!picked && !noMatch) e.match = "Choose the matching institution, or say none of them match";
      if (!pincodeOk) e.pincode = "Pincode has 6 digits";
    }
    if (step === 1) {
      if (!form.receivedOn) e.receivedOn = "Enter the date received";
      if (!form.source) e.source = "Choose a source";
      if (!form.category) e.category = "Choose a category";
      if (form.subject.trim().length < 5) e.subject = "Subject is too short";
      if (form.description.trim().length < 20) e.description = "Describe the complaint in at least 20 characters";
      if (choosesBureau && !form.bureauId) e.bureauId = "Choose a bureau";
    }
    setStepError(e);
    if (Object.keys(e).length === 0) setStep((s) => s + 1);
  };

  const bureauName = choosesBureau ? lookups?.bureaus.find((b) => b.id === form.bureauId)?.name : me?.user.bureau?.name;
  const relations = useMemo(() => (step === 2 ? (preview.data?.relations ?? []) : []), [step, preview.data]);
  const overlaps = relations.filter((r) => r.type === "OVERLAP");

  return (
    <>
      <PageHeader eyebrow="New complaint" title="Register a case" description="Record a complaint exactly as it was received." />

      <ol className="mb-6 flex flex-wrap gap-2" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li
            key={label}
            aria-current={i === step ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1 text-sm",
              i === step ? "border-accent bg-accent-soft font-medium text-accent" : i < step ? "border-line text-ink" : "border-line text-muted",
            )}
          >
            <span className="flex size-5 items-center justify-center rounded-full bg-surface text-xs">
              {i < step ? <Check className="size-3" aria-hidden /> : i + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>

      <Card className="max-w-3xl">
        <CardBody className="space-y-5 py-6">
          {step === 0 && (
            <>
              <div>
                <Label htmlFor="raw">Institution name as written in the complaint</Label>
                <Input
                  id="raw"
                  value={raw}
                  autoFocus
                  onChange={(e) => {
                    setRaw(e.target.value);
                    setPicked(null);
                    setNoMatch(false);
                  }}
                  placeholder="For example: Tamirabarani Inst of Tech, Tirunelveli"
                  invalid={Boolean(errs.rawInstitutionName)}
                />
                <FieldError>{errs.rawInstitutionName}</FieldError>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="pincode">Pincode, if the complaint gives one</Label>
                  <Input id="pincode" inputMode="numeric" maxLength={6} value={clues.pincode}
                    onChange={(e) => setClues((c) => ({ ...c, pincode: e.target.value.replace(/\D/g, "") }))} invalid={Boolean(errs.pincode)} />
                  <FieldError>{errs.pincode}</FieldError>
                </div>
                <div>
                  <Label htmlFor="district">District or town</Label>
                  <Input id="district" value={clues.district} onChange={(e) => setClues((c) => ({ ...c, district: e.target.value }))} />
                </div>
              </div>

              {matchKey.name.length >= 3 && (
                <section aria-live="polite">
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">
                    <Sparkles className="size-4 text-accent" aria-hidden /> Did you mean…
                  </p>
                  {matches.isLoading ? (
                    <p className="text-sm text-muted">Looking for matching institutions…</p>
                  ) : matches.data?.length ? (
                    <div className="grid gap-2">
                      {matches.data.map((m) => (
                        <MatchCard
                          key={m.institution.id}
                          match={m}
                          selected={picked?.institution.id === m.institution.id}
                          onSelect={() => {
                            setPicked(picked?.institution.id === m.institution.id ? null : m);
                            setNoMatch(false);
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted">
                      No institution on record matches with enough confidence. Add the pincode or district if the complaint mentions them.
                    </p>
                  )}
                  <label className="mt-3 flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={noMatch} onChange={(e) => { setNoMatch(e.target.checked); if (e.target.checked) setPicked(null); }} />
                    None of these. Save the case without linking it to an institution.
                  </label>
                  <FieldError>{errs.match}</FieldError>
                </section>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <div className="grid gap-5 sm:grid-cols-3">
                <div>
                  <Label htmlFor="receivedOn">Received on</Label>
                  <Input id="receivedOn" type="date" value={form.receivedOn} onChange={set("receivedOn")} invalid={Boolean(errs.receivedOn)} />
                  <FieldError>{errs.receivedOn}</FieldError>
                </div>
                <div>
                  <Label htmlFor="source">Source</Label>
                  <Select id="source" value={form.source} onChange={set("source")} invalid={Boolean(errs.source)}>
                    <option value="">Choose…</option>
                    {lookups?.sources.map((s) => <option key={s}>{s}</option>)}
                  </Select>
                  <FieldError>{errs.source}</FieldError>
                </div>
                <div>
                  <Label htmlFor="category">Category</Label>
                  <Select id="category" value={form.category} onChange={set("category")} invalid={Boolean(errs.category)}>
                    <option value="">Choose…</option>
                    {lookups?.categories.map((c) => <option key={c}>{c}</option>)}
                  </Select>
                  <FieldError>{errs.category}</FieldError>
                </div>
              </div>
              {choosesBureau && (
                <div>
                  <Label htmlFor="bureauId">Bureau that will handle it</Label>
                  <Select id="bureauId" value={form.bureauId} onChange={set("bureauId")} invalid={Boolean(errs.bureauId)}>
                    <option value="">Choose…</option>
                    {lookups?.bureaus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </Select>
                  <FieldError>{errs.bureauId}</FieldError>
                </div>
              )}
              <div>
                <Label htmlFor="subject">Subject</Label>
                <Input id="subject" value={form.subject} onChange={set("subject")} invalid={Boolean(errs.subject)} placeholder="One line summary" />
                <FieldError>{errs.subject}</FieldError>
              </div>
              <div>
                <Label htmlFor="description">Complaint text</Label>
                <Textarea id="description" rows={7} value={form.description} onChange={set("description")} invalid={Boolean(errs.description)} />
                <FieldError>{errs.description}</FieldError>
              </div>

              <section className="rounded-card border border-line bg-page p-4" aria-label="Complaint fingerprint">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">Complaint fingerprint</p>
                  <p className="text-xs text-muted">
                    {fpEdited ? "Corrected by you" : "Filled in from the text. Correct anything that is wrong."}
                  </p>
                </div>
                {fp ? (
                  <div className="grid gap-3 sm:grid-cols-5">
                    <Chip label="Issue">
                      <Select value={fp.issueType} onChange={(e) => setFpField("issueType", e.target.value)} className="h-8 capitalize">
                        {lookups?.issueTypes.map((t) => <option key={t} value={t}>{t}</option>)}
                      </Select>
                    </Chip>
                    <Chip label="Year">
                      <Input className="h-8" inputMode="numeric" value={fp.year ?? ""}
                        onChange={(e) => setFpField("year", e.target.value ? Number(e.target.value.replace(/\D/g, "").slice(0, 4)) : null)} />
                    </Chip>
                    <Chip label="Course">
                      <Input className="h-8" value={fp.course ?? ""} onChange={(e) => setFpField("course", e.target.value || null)} />
                    </Chip>
                    <Chip label="Amount (₹)">
                      <Input className="h-8" inputMode="numeric" value={fp.amount ?? ""}
                        onChange={(e) => setFpField("amount", e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null)} />
                    </Chip>
                    <Chip label="Remedy">
                      <Select value={fp.remedy ?? ""} onChange={(e) => setFpField("remedy", e.target.value || null)} className="h-8 capitalize">
                        <option value="">None</option>
                        {lookups?.remedies.map((r) => <option key={r} value={r}>{r}</option>)}
                      </Select>
                    </Chip>
                  </div>
                ) : (
                  <p className="text-sm text-muted">Type the complaint text to fill this in.</p>
                )}
                {preview.data?.fingerprint.urgent && !fpEdited && (
                  <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-danger">
                    <AlertTriangle className="size-4" aria-hidden /> Safety complaint: treat as urgent.
                  </p>
                )}
              </section>
            </>
          )}

          {step === 2 && (
            <>
              {picked && (preview.isLoading || preview.isFetching) && !preview.data && <p className="text-sm text-muted">Checking for related cases…</p>}
              {step === 2 && preview.data && preview.data.genuineness.length > 0 && (
                <section className="rounded-card border border-pending/30 bg-pending-bg p-4 text-sm" aria-label="Needs verification">
                  <p className="font-semibold text-pending">This complaint will be marked “Needs verification”</p>
                  <ul className="mt-1 list-disc pl-5">
                    {preview.data.genuineness.map((r) => <li key={r}>{r}</li>)}
                  </ul>
                  <p className="mt-1 text-xs text-muted">You can still save it. An officer clears the flag after checking with the complainant.</p>
                </section>
              )}
              {relations.length > 0 && (
                <section className="rounded-card border border-overlap/30 bg-overlap-bg p-4" aria-label="Related cases">
                  <p className="flex items-center gap-2 font-semibold text-overlap">
                    <GitMerge className="size-4" aria-hidden />
                    {overlaps.length > 0
                      ? `This may overlap with ${overlaps.length} open case${overlaps.length === 1 ? "" : "s"} in another bureau`
                      : `This may be a duplicate of ${relations.length} case${relations.length === 1 ? "" : "s"}`}
                  </p>
                  <p className="mt-1 text-sm">
                    You can still save. The bureaus involved will be asked to confirm or reject the link; nothing is linked automatically.
                  </p>
                  <ul className="mt-3 space-y-3">
                    {relations.map((r) => (
                      <li key={r.other.id} className="rounded-lg bg-surface p-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <p className="flex items-center gap-2 text-sm font-medium">
                            {r.type === "OVERLAP" ? "Possible overlap" : "Possible duplicate"}: {r.other.caseNo}
                            <span className="text-muted">({r.other.bureau.name})</span>
                            <StatusBadge status={r.other.status} />
                          </p>
                          <ConfidenceMeter value={r.confidence} className="w-36" />
                        </div>
                        <WhyList reasons={r.reasons} title={null} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[180px_1fr]">
                <dt className="text-muted">Institution as written</dt>
                <dd>{raw}</dd>
                <dt className="text-muted">Matched institution</dt>
                <dd>
                  {picked ? (
                    <>
                      {picked.institution.name} ({picked.institution.permanentId}) ·{" "}
                      <span className="text-muted">{picked.level} confidence, {picked.confidence}%</span>
                    </>
                  ) : (
                    <span className="text-muted">Not linked. Overlap checks need a matched institution.</span>
                  )}
                </dd>
                <dt className="text-muted">Received on</dt>
                <dd>{form.receivedOn && formatDate(form.receivedOn)}</dd>
                <dt className="text-muted">Source · Category</dt>
                <dd>{form.source} · {form.category}</dd>
                <dt className="text-muted">Handled by</dt>
                <dd>{bureauName}</dd>
                <dt className="text-muted">Fingerprint</dt>
                <dd className="capitalize">
                  {fp ? [fp.issueType, fp.year, fp.course, fp.amount ? `₹${fp.amount.toLocaleString("en-IN")}` : null, fp.remedy].filter(Boolean).join(" · ") : "—"}
                </dd>
                <dt className="text-muted">Subject</dt>
                <dd>{form.subject}</dd>
                <dt className="text-muted">Complaint text</dt>
                <dd className="whitespace-pre-wrap">{form.description}</dd>
              </dl>
            </>
          )}

          {save.error && Object.keys(serverFields).length === 0 && <FieldError>{save.error.message}</FieldError>}
          {save.error && Object.keys(serverFields).length > 0 && (
            <FieldError>Some details need fixing. Go back and check the highlighted fields.</FieldError>
          )}
        </CardBody>
        <div className="flex items-center justify-between border-t border-line px-6 py-4">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
              <ChevronLeft className="size-4" aria-hidden /> Back
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => router.push("/cases")}>Cancel</Button>
          )}
          {step < 2 ? (
            <Button variant="primary" onClick={next}>Continue</Button>
          ) : (
            <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save case"}
            </Button>
          )}
        </div>
      </Card>
    </>
  );
}

function Chip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-muted">{label}</span>
      {children}
    </label>
  );
}
