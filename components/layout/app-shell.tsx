"use client";

import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";
import { useClarityRole } from "@/components/analytics/clarity";
import { useMe } from "./use-me";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { data: me } = useMe();
  useClarityRole(me?.user.role);
  return (
    <div className="flex min-h-screen">
      <Sidebar me={me} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="tricolour md:hidden" />
        <TopBar me={me} />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** Small label above the title: the section of the app this page belongs to. */
  eyebrow?: string;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h1 className="text-[26px] leading-tight font-semibold">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-muted">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
