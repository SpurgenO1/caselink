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
  Menu,
  Settings,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Wordmark } from "@/components/brand/seal";
import { roleLabel } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type { Me } from "./use-me";

type Item = { href: string; label: string; icon: LucideIcon; badge?: number; adminOnly?: boolean };
type Section = { title: string; items: Item[] };

function sections(me?: Me): Section[] {
  return [
    {
      title: "Work",
      items: [
        { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
        { href: "/cases", label: "Cases", icon: FolderOpen },
        { href: "/overlaps", label: "Overlaps", icon: GitMerge, badge: me?.badges.overlaps },
        { href: "/coordination", label: "Coordination", icon: Users },
      ],
    },
    {
      title: "Insight",
      items: [
        { href: "/institutions", label: "Institutions", icon: Building2 },
        { href: "/reports", label: "Reports", icon: FileText },
      ],
    },
    { title: "System", items: [{ href: "/admin", label: "Admin", icon: Settings, adminOnly: true }] },
  ];
}

function NavList({ me, onNavigate }: { me?: Me; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Main">
      {sections(me).map((section) => {
        const items = section.items.filter((item) => !item.adminOnly || me?.user.role === "ADMIN");
        if (!items.length) return null;
        return (
          <div key={section.title}>
            <p className="mb-2 px-3 text-[10.5px] font-semibold tracking-[0.14em] text-navy-ink/60 uppercase">{section.title}</p>
            <ul className="space-y-0.5">
              {items.map(({ href, label, icon: Icon, badge }) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                        active ? "bg-white/10 font-medium text-white" : "text-navy-ink/80 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      {active && <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full bg-saffron" aria-hidden />}
                      <Icon className="size-4" aria-hidden />
                      <span className="flex-1">{label}</span>
                      {badge ? (
                        <span className="rounded-full bg-saffron px-2 py-0.5 text-[11px] font-semibold text-navy" aria-label={`${badge} waiting for a decision`}>
                          {badge}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function Brand({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link href="/dashboard" onClick={onNavigate} className="flex h-16 items-center px-5 text-white">
      <Wordmark />
    </Link>
  );
}

/** Who is signed in, with their bureau: always visible, so judges know whose view they see. */
function SignedIn({ me }: { me?: Me }) {
  if (!me) return <div className="h-16" />;
  const initials = me.user.name.replace(/^Dr\.\s*/, "").split(/\s+/).map((w) => w[0]).slice(0, 2).join("");
  return (
    <div className="mx-3 mb-3 flex items-center gap-3 rounded-xl bg-white/5 p-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-navy-3 text-xs font-semibold text-white">{initials}</span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-medium text-white">{me.user.name}</span>
        <span className="block truncate text-[11px] text-navy-ink/70">
          {me.user.bureau?.name ?? me.user.region?.name ?? roleLabel[me.user.role]}
        </span>
      </span>
    </div>
  );
}

export function Sidebar({ me }: { me?: Me }) {
  return (
    <aside className="guilloche sticky top-0 hidden h-screen w-64 shrink-0 flex-col md:flex">
      <div className="tricolour" />
      <Brand />
      <NavList me={me} />
      <SignedIn me={me} />
      <p className="border-t border-white/10 px-5 py-3 text-[11px] text-navy-ink/60">SIH26264 prototype · fictional data</p>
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
          <button className="absolute inset-0 bg-slate-900/50" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="guilloche relative flex h-full w-72 max-w-[85vw] flex-col shadow-xl">
            <div className="tricolour" />
            <div className="flex items-center justify-between pr-3">
              <Brand onNavigate={() => setOpen(false)} />
              <button onClick={() => setOpen(false)} className="rounded p-2 text-navy-ink hover:bg-white/10" aria-label="Close menu">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <NavList me={me} onNavigate={() => setOpen(false)} />
            <SignedIn me={me} />
          </aside>
        </div>
      )}
    </>
  );
}
