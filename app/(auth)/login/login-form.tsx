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
    queryFn: () => api<{ enabled: boolean; roles: Role[] }>("/auth/demo"),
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

      {cards.data?.enabled && (
        <div className="mt-10">
          <p className="mb-3 text-xs font-medium tracking-wide text-muted uppercase">Demo accounts</p>
          <div className="grid gap-2">
            {cards.data.roles.map((role) => {
              const Icon = ROLE_ICON[role] ?? Building2;
              return (
                <button
                  key={role}
                  type="button"
                  disabled={busy}
                  onClick={() => demo.mutate(role)}
                  className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 text-left hover:border-accent disabled:opacity-50"
                >
                  <Icon className="size-4 text-accent" aria-hidden />
                  <span>
                    Sign in as <span className="font-medium">{roleLabel[role]}</span>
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
