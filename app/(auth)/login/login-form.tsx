"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Building2, Gavel, Landmark, MapPin, Settings, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import { roleLabel, type Role } from "@/lib/schemas";
import { cn } from "@/lib/utils";

const ROLE_ICON: Partial<Record<Role, LucideIcon>> = {
  RB_OFFICER: Gavel,
  PGRC_OFFICER: Building2,
  REGIONAL_OFFICER: MapPin,
  SENIOR_MANAGEMENT: Landmark,
  ADMIN: Settings,
};

const ROLE_ORDER: Role[] = ["SENIOR_MANAGEMENT", "RB_OFFICER", "PGRC_OFFICER", "REGIONAL_OFFICER", "ADMIN"];

/** What each desk is for, in a line, so a first-time visitor knows which tile to try. */
const ROLE_HINT: Partial<Record<Role, string>> = {
  SENIOR_MANAGEMENT: "The whole picture: every bureau, overdue cases, reports",
  RB_OFFICER: "Regulation Bureau desk: overlap inbox and linked cases",
  PGRC_OFFICER: "Grievance cell: register a complaint and see the matching",
  REGIONAL_OFFICER: "Regional office: cases from the southern region",
  ADMIN: "Settings, the demo clock and the audit check",
};

export function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showForm, setShowForm] = useState(false);

  const goIn = () => {
    router.replace(next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
    router.refresh();
  };

  const login = useMutation({
    mutationFn: () => api("/auth/login", { method: "POST", json: { email, password } }),
    onSuccess: goIn,
  });
  const demo = useMutation({
    mutationFn: (role: Role) => api("/auth/demo", { method: "POST", json: { role } }),
    onSuccess: goIn,
  });
  const cards = useQuery({
    queryKey: ["auth", "demo"],
    queryFn: () =>
      api<{ enabled: boolean; roles: Role[]; accounts: { role: Role; name: string; unit: string | null; code: string | null }[] }>("/auth/demo"),
  });

  const fields = login.error instanceof ApiClientError ? login.error.fields : {};
  const busy = login.isPending || demo.isPending;

  const accounts = [...(cards.data?.enabled ? cards.data.accounts : [])].sort(
    (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role),
  );
  // Judges have no password: the officer tiles come first and the email form waits behind a link.
  const formOpen = showForm || cards.isError || (cards.isSuccess && accounts.length === 0);

  return (
    <>
      {accounts.length > 0 && (
        <div className="mt-6 space-y-2">
          {accounts.map((a) => {
            const Icon = ROLE_ICON[a.role] ?? Building2;
            const pending = demo.isPending && demo.variables === a.role;
            const first = a.role === "SENIOR_MANAGEMENT";
            return (
              <button
                key={a.role}
                type="button"
                disabled={busy}
                onClick={() => demo.mutate(a.role)}
                className={cn(
                  "group flex w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left transition hover:-translate-y-px hover:border-accent hover:shadow-card disabled:opacity-60",
                  first ? "border-accent/50 ring-2 ring-accent/15" : "border-line",
                )}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-navy text-white group-hover:bg-accent">
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {roleLabel[a.role].replace("Public Grievance Redressal Cell", "PGRC")}
                    {first && (
                      <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase">Start here</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {pending ? "Signing in…" : ROLE_HINT[a.role] ?? `${a.name}${a.code ? ` · ${a.code}` : ""}`}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden />
              </button>
            );
          })}
          {demo.error && <FieldError>{demo.error.message}</FieldError>}
        </div>
      )}

      {!formOpen && cards.isSuccess && (
        <button type="button" onClick={() => setShowForm(true)} className="mt-5 text-sm font-medium text-accent hover:underline">
          Have an officer account? Sign in with email
        </button>
      )}

      {formOpen && (
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            login.mutate();
          }}
        >
          <div>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              invalid={Boolean(fields.email)}
              required
            />
            <FieldError>{fields.email}</FieldError>
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              invalid={Boolean(fields.password)}
              required
            />
            <FieldError>{fields.password}</FieldError>
          </div>
          {login.error && !fields.email && !fields.password && <FieldError>{login.error.message}</FieldError>}
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
            {login.isPending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      )}
    </>
  );
}
