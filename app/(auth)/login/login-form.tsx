"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Building2, Gavel, Landmark, MapPin, Settings, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import { roleLabel, type Role } from "@/lib/schemas";

const ROLE_ICON: Partial<Record<Role, LucideIcon>> = {
  RB_OFFICER: Gavel,
  PGRC_OFFICER: Building2,
  REGIONAL_OFFICER: MapPin,
  SENIOR_MANAGEMENT: Landmark,
  ADMIN: Settings,
};

export function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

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

  return (
    <>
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

      {cards.data?.enabled && cards.data.accounts.length > 0 && (
        <div className="mt-8">
          <div className="mb-3 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">Or try a demo officer</span>
            <span className="h-px flex-1 bg-line" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {cards.data.accounts.map((a) => {
              const Icon = ROLE_ICON[a.role] ?? Building2;
              const pending = demo.isPending && demo.variables === a.role;
              return (
                <button
                  key={a.role}
                  type="button"
                  disabled={busy}
                  onClick={() => demo.mutate(a.role)}
                  className="group flex items-start gap-3 rounded-xl border border-line bg-surface p-3 text-left transition hover:-translate-y-px hover:border-accent hover:shadow-card disabled:opacity-60"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-navy text-white group-hover:bg-accent">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[13px] font-semibold">{roleLabel[a.role].replace("Public Grievance Redressal Cell", "PGRC")}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {pending ? "Signing in…" : `${a.name}${a.code ? ` · ${a.code}` : ""}`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {demo.error && <FieldError>{demo.error.message}</FieldError>}
        </div>
      )}
    </>
  );
}
