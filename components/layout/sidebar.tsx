"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Building2,
  FileText,
  FolderOpen,
  GitMerge,
  LayoutDashboard,
  Link2,
  Menu,
  Settings,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Me } from "./use-me";

type Item = { href: string; label: string; icon: LucideIcon; badge?: number; adminOnly?: boolean };

function NavList({ me, onNavigate }: { me?: Me; onNavigate?: () => void }) {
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
    <nav className="flex-1 space-y-0.5 p-3" aria-label="Main">
      {items
        .filter((item) => !item.adminOnly || me?.user.role === "ADMIN")
        .map(({ href, label, icon: Icon, badge }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm",
                active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-page hover:text-ink",
              )}
            >
              <Icon className="size-4" aria-hidden />
              <span className="flex-1">{label}</span>
              {badge ? (
                <span className="rounded-full bg-overlap-bg px-2 py-0.5 text-xs font-medium text-overlap" aria-label={`${badge} waiting for a decision`}>
                  {badge}
                </span>
              ) : null}
            </Link>
          );
        })}
    </nav>
  );
}

function Brand({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  return (
    <Link href="/dashboard" onClick={onNavigate} className={cn("flex h-14 items-center gap-2 border-b border-line px-5 text-base font-semibold", className)}>
      <Link2 className="size-5 text-accent" aria-hidden /> CaseLink
    </Link>
  );
}

export function Sidebar({ me }: { me?: Me }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-surface md:flex">
      <Brand />
      <NavList me={me} />
      <p className="border-t border-line px-5 py-3 text-xs text-muted">Prototype · fictional data</p>
    </aside>
  );
}

/** Phones: a menu button in the top bar opens the same navigation as a drawer. */
export function MobileNav({ me }: { me?: Me }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg p-2 text-muted hover:bg-page hover:text-ink md:hidden"
        aria-label="Open menu"
        aria-expanded={open}
      >
        <Menu className="size-5" aria-hidden />
      </button>
      {open && (
        <div className="fixed inset-0 z-30 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-slate-900/40" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line pr-3">
              <Brand onNavigate={() => setOpen(false)} className="border-b-0" />
              <button onClick={() => setOpen(false)} className="rounded p-2 text-muted hover:bg-page" aria-label="Close menu">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <NavList me={me} onNavigate={() => setOpen(false)} />
            {me && (
              <p className="border-t border-line px-5 py-3 text-xs text-muted">
                Signed in as {me.user.name}
                {me.user.bureau && ` · ${me.user.bureau.name}`}
              </p>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
