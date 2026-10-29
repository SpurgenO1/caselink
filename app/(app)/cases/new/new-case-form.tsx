"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, Check, ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { useMe } from "@/components/layout/use-me";
import { useLookups } from "@/components/hooks/use-lookups";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/fields";
import { FieldError, Input, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import { OFFICER_ROLES } from "@/lib/schemas";
import { cn, formatDate, isoDateIST } from "@/lib/utils";

type Institution = {
  id: string;
  name: string;
  permanentId: string;
  district: string | null;
  state: string | null;
  pincode: string | null;
  region: { code: string } | null;
};

const STEPS = ["Institution", "Complaint details", "Review and save"];

export function NewCaseForm() {
  const router = useRouter();
  const { data: me } = useMe();
  const { data: lookups } = useLookups();
  const [step, setStep] = useState(0);
  const [raw, setRaw] = useState("");
  const [picked, setPicked] = useState<Institution | null>(null);
  const [form, setForm] = useState({ receivedOn: "", source: "", category: "", subject: "", description: "", bureauId: "" });
  const [stepError, setStepError] = useState<Record<string, string>>({});

  useEffect(() => {
    if (me && !form.receivedOn) setForm((f) => ({ ...f, receivedOn: isoDateIST(me.clock.now) }));
  }, [me, form.receivedOn]);

  // 300 ms debounce, as in the blueprint's connection map.
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(raw.trim()), 300);
    return () => clearTimeout(t);
  }, [raw]);
  const results = useQuery({
    queryKey: ["institutions", term],
    queryFn: () => api<Institution[]>(`/institutions?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
  });

  const save = useMutation({
    mutationFn: () =>
      api<{ id: string; caseNo: string }>("/cases", {
        method: "POST",
        json: { ...form, rawInstitutionName: raw.trim(), institutionId: picked?.id, bureauId: form.bureauId || undefined },
      }),
    onSuccess: (c) => router.push(`/cases/${c.id}`),
  });
  const serverFields = save.error instanceof ApiClientError ? save.error.fields : {};
  const errs = { ...stepError, ...serverFields };

  const choosesBureau = me ? !OFFICER_ROLES.includes(me.user.role) : false;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const next = () => {
    const e: Record<string, string> = {};
    if (step === 0 && raw.trim().length < 3) e.rawInstitutionName = "Enter the institution name as written in the complaint";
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

  const bureauName = choosesBureau
    ? lookups?.bureaus.find((b) => b.id === form.bureauId)?.name
    : me?.user.bureau?.name;

  return (
    <>
      <PageHeader title="Register a case" description="Record a complaint exactly as it was received." />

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
                  }}
                  placeholder="For example: Thamirabarani Inst. of Tech., Tirunelveli"
                  invalid={Boolean(errs.rawInstitutionName)}
                />
                <FieldError>{errs.rawInstitutionName}</FieldError>
              </div>

              {term.length >= 2 && (
                <div>
                  <p className="mb-2 text-sm font-medium">Link it to an institution on record</p>
                  {results.isLoading ? (
                    <p className="text-sm text-muted">Searching…</p>
                  ) : results.data?.length ? (
                    <ul className="grid gap-2">
                      {results.data.map((inst) => (
                        <li key={inst.id}>
                          <button
                            type="button"
                            onClick={() => setPicked(picked?.id === inst.id ? null : inst)}
                            aria-pressed={picked?.id === inst.id}
                            className={cn(
                              "flex w-full items-start gap-3 rounded-card border px-4 py-3 text-left",
                              picked?.id === inst.id ? "border-accent bg-accent-soft" : "border-line hover:border-accent",
                            )}
                          >
                            <Building2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                            <span className="flex-1">
                              <span className="block font-medium">{inst.name}</span>
                              <span className="text-xs text-muted">
                                Permanent ID {inst.permanentId} · {inst.district}, {inst.state} {inst.pincode}
                              </span>
                            </span>
                            {picked?.id === inst.id && <Check className="size-4 text-accent" aria-label="Selected" />}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted">No institution on record matches this text. You can still save the case as written.</p>
                  )}
                  <p className="mt-2 text-xs text-muted">
                    This is a plain text search. Fuzzy matching with confidence and reasons comes in the next phase.
                  </p>
                </div>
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
            </>
          )}

          {step === 2 && (
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[180px_1fr]">
              <dt className="text-muted">Institution as written</dt>
              <dd>{raw}</dd>
              <dt className="text-muted">Linked institution</dt>
              <dd>{picked ? `${picked.name} (${picked.permanentId})` : <span className="text-muted">Not linked yet</span>}</dd>
              <dt className="text-muted">Received on</dt>
              <dd>{form.receivedOn && formatDate(form.receivedOn)}</dd>
              <dt className="text-muted">Source · Category</dt>
              <dd>{form.source} · {form.category}</dd>
              <dt className="text-muted">Handled by</dt>
              <dd>{bureauName}</dd>
              <dt className="text-muted">Subject</dt>
              <dd>{form.subject}</dd>
              <dt className="text-muted">Complaint text</dt>
              <dd className="whitespace-pre-wrap">{form.description}</dd>
            </dl>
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
