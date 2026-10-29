"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { UserPlus } from "lucide-react";
import { useMe } from "@/components/layout/use-me";
import { useLookups } from "@/components/hooks/use-lookups";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/fields";
import { FieldError, Input, Label } from "@/components/ui/input";
import { api, ApiClientError } from "@/lib/api-client";
import { roleLabel, roles, type Role } from "@/lib/schemas";
import { cn } from "@/lib/utils";

type User = {
  id: string; name: string; email: string; role: Role; isActive: boolean;
  bureauId: string | null; regionId: string | null;
  bureau: { code: string; name: string } | null; region: { code: string; name: string } | null;
};

export function UsersTable() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: lookups } = useLookups();
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => api<User[]>("/admin/users") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-users"] });

  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Partial<Pick<User, "role" | "bureauId" | "regionId" | "isActive">>) =>
      api(`/admin/users/${id}`, { method: "PATCH", json: body }),
    onSuccess: refresh,
  });

  const [form, setForm] = useState({ name: "", email: "", role: "PGRC_OFFICER" as Role, bureauId: "", regionId: "", password: "" });
  const create = useMutation({
    mutationFn: () =>
      api("/admin/users", {
        method: "POST",
        json: { ...form, bureauId: form.bureauId || undefined, regionId: form.regionId || undefined, password: form.password || undefined },
      }),
    onSuccess: () => {
      setForm({ name: "", email: "", role: "PGRC_OFFICER", bureauId: "", regionId: "", password: "" });
      refresh();
    },
  });
  const fields = create.error instanceof ApiClientError ? create.error.fields : {};

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-page text-xs text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Bureau</th>
                <th className="px-4 py-3 font-medium">Region</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.data?.map((u) => {
                const self = u.id === me?.user.id;
                return (
                  <tr key={u.id} className={cn(!u.isActive && "opacity-60")}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{u.name}{self && <span className="ml-1 text-xs text-muted">(you)</span>}</p>
                      <p className="text-xs text-muted">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Select className="h-8 w-56" value={u.role} disabled={self} aria-label={`Role of ${u.name}`}
                        onChange={(e) => update.mutate({ id: u.id, role: e.target.value as Role })}>
                        {roles.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <Select className="h-8 w-44" value={u.bureauId ?? ""} aria-label={`Bureau of ${u.name}`}
                        onChange={(e) => update.mutate({ id: u.id, bureauId: e.target.value || null })}>
                        <option value="">None</option>
                        {lookups?.bureaus.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <Select className="h-8 w-32" value={u.regionId ?? ""} aria-label={`Region of ${u.name}`}
                        onChange={(e) => update.mutate({ id: u.id, regionId: e.target.value || null })}>
                        <option value="">None</option>
                        {lookups?.regions.map((r) => <option key={r.id} value={r.id}>{r.code}</option>)}
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <Button size="sm" disabled={self} onClick={() => update.mutate({ id: u.id, isActive: !u.isActive })}>
                        {u.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {update.error && <CardBody><FieldError>{update.error.message}</FieldError></CardBody>}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Add a user</CardTitle>
          <p className="text-xs text-muted">Officers need a bureau; regional officers need a region. Users are never deleted, only deactivated.</p>
        </CardHeader>
        <CardBody>
          <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <div>
              <Label htmlFor="u-name">Name</Label>
              <Input id="u-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} invalid={Boolean(fields.name)} required />
              <FieldError>{fields.name}</FieldError>
            </div>
            <div>
              <Label htmlFor="u-email">Email</Label>
              <Input id="u-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} invalid={Boolean(fields.email)} required />
              <FieldError>{fields.email}</FieldError>
            </div>
            <div>
              <Label htmlFor="u-role">Role</Label>
              <Select id="u-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                {roles.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="u-bureau">Bureau</Label>
              <Select id="u-bureau" value={form.bureauId} onChange={(e) => setForm({ ...form, bureauId: e.target.value })} invalid={Boolean(fields.bureauId)}>
                <option value="">None</option>
                {lookups?.bureaus.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
              <FieldError>{fields.bureauId}</FieldError>
            </div>
            <div>
              <Label htmlFor="u-region">Region</Label>
              <Select id="u-region" value={form.regionId} onChange={(e) => setForm({ ...form, regionId: e.target.value })} invalid={Boolean(fields.regionId)}>
                <option value="">None</option>
                {lookups?.regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
              <FieldError>{fields.regionId}</FieldError>
            </div>
            <div>
              <Label htmlFor="u-pass">Password (Supabase only)</Label>
              <Input id="u-pass" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Leave empty to use the demo password" />
              <FieldError>{fields.password}</FieldError>
            </div>
            <div className="flex items-end justify-end gap-3 sm:col-span-2 lg:col-span-3">
              {create.error && Object.keys(fields).length === 0 && <FieldError>{create.error.message}</FieldError>}
              <Button type="submit" variant="primary" disabled={create.isPending}>
                <UserPlus className="size-4" aria-hidden /> {create.isPending ? "Adding…" : "Add user"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
