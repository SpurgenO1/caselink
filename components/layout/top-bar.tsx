"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { CalendarClock, LogOut, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { roleLabel } from "@/lib/schemas";
import { cn, formatDate } from "@/lib/utils";
import { AlertsMenu } from "./alerts-menu";
import { MobileNav } from "./sidebar";
import type { Me } from "./use-me";

export function TopBar({ me }: { me?: Me }) {
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);

  // Ctrl+K (or Cmd+K) jumps to global search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      router.replace("/login");
      router.refresh();
    },
  });

  const moved = (me?.clock.offsetDays ?? 0) !== 0;

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-surface px-3 sm:gap-4 sm:px-6 lg:px-8">
      <MobileNav me={me} />
      <form
        role="search"
        className="relative max-w-md flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          const q = searchRef.current?.value.trim();
          if (q) router.push(`/cases?q=${encodeURIComponent(q)}`);
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          ref={searchRef}
          type="search"
          placeholder="Search institution, Permanent ID or Case ID"
          aria-label="Search"
          className="h-10 w-full rounded-xl border border-line bg-page pr-14 pl-9 text-sm placeholder:text-muted focus:border-accent focus:bg-surface focus:ring-4 focus:ring-accent/10 focus:outline-none"
        />
        <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border sm:block border-line bg-surface px-1.5 text-[11px] text-muted">
          Ctrl K
        </kbd>
      </form>

      <div className="ml-auto flex items-center gap-1 sm:gap-3">
        {me && (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium whitespace-nowrap sm:px-3",
              moved ? "bg-pending-bg text-pending" : "bg-page text-muted",
            )}
            title={moved ? `Demo clock moved ${me.clock.offsetDays > 0 ? "+" : ""}${me.clock.offsetDays} days` : "Today"}
          >
            <CalendarClock className="size-3.5" aria-hidden />
            {moved && <span className="hidden sm:inline">Simulated:</span>}
            {formatDate(me.clock.now)}
          </span>
        )}

        <AlertsMenu count={me?.badges.alerts ?? 0} />

        {me && (
          <div className="flex items-center gap-2 border-l border-line pl-2 sm:gap-3 sm:pl-3">
            <span
              className="hidden items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3 pl-1 text-xs lg:inline-flex"
              title={`${me.user.name} · ${me.user.bureau?.name ?? me.user.region?.name ?? roleLabel[me.user.role]}`}
            >
              {(me.user.bureau || me.user.region) && (
                <span className="rounded-full bg-navy px-2 py-0.5 font-semibold text-white">{me.user.bureau?.code ?? me.user.region?.code}</span>
              )}
              <span className="font-medium text-ink">{roleLabel[me.user.role]}</span>
            </span>
            {(me.user.bureau || me.user.region) && (
              <span className="rounded-full bg-navy px-2 py-0.5 text-xs font-semibold text-white lg:hidden" title={me.user.name}>
                {me.user.bureau?.code ?? me.user.region?.code}
              </span>
            )}
            <button
              type="button"
              onClick={() => logout.mutate()}
              className="rounded-lg p-2 text-muted hover:bg-page hover:text-ink"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="size-4" aria-hidden />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
