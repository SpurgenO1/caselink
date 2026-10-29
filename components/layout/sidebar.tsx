"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  FileText,
  FolderOpen,
  GitMerge,
  LayoutDashboard,
  Link2,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Me } from "./use-me";

type Item = { href: string; label: string; icon: LucideIcon; badge?: number; adminOnly?: boolean };

export function Sidebar({ me }: { me?: Me }) {
  const pathname = usePathname();
  const items: Item[] = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/cases", label: "Cases", icon: FolderOpen },
    { href: "/overlaps", label: "Overlaps", icon: GitMerge, badge: me?.badges.overlaps },
    { href: "/institutions", label: "Institutions", icon: Building2 },
    { href: "/coordination", label: "Coordination", icon: Users },
    { href: "/reports", label: "Reports", icon: FileText },
    { href: "/admin", label: "Admin", icon: Settings, adminOnly: true },
  ];

  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-surface md:flex">
      <Link href="/dashboard" className="flex h-14 items-center gap-2 border-b border-line px-5 text-base font-semibold">
        <Link2 className="size-5 text-accent" aria-hidden /> CaseLink
      </Link>
      <nav className="flex-1 space-y-0.5 p-3" aria-label="Main">
        {items
          .filter((item) => !item.adminOnly || me?.user.role === "ADMIN")
          .map(({ href, label, icon: Icon, badge }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm",
                  active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-page hover:text-ink",
                )}
              >
                <Icon className="size-4" aria-hidden />
                <span className="flex-1">{label}</span>
                {badge ? (
                  <span
                    className="rounded-full bg-overlap-bg px-2 py-0.5 text-xs font-medium text-overlap"
                    aria-label={`${badge} waiting`}
                  >
                    {badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
      </nav>
      <p className="border-t border-line px-5 py-3 text-xs text-muted">Prototype · fictional data</p>
    </aside>
  );
}
