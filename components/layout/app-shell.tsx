"use client";

import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";
import { useMe } from "./use-me";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { data: me } = useMe();
  return (
    <div className="flex min-h-screen">
      <Sidebar me={me} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar me={me} />
        <main className="mx-auto w-full max-w-7xl flex-1 p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p className="mt-1 text-muted">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
