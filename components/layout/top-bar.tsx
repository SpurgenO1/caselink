"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Bell, CalendarClock, LogOut, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { roleLabel } from "@/lib/schemas";
import { cn, formatDate } from "@/lib/utils";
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
    <header className="sticky top-0 z-10 flex h-14 items-center gap-4 border-b border-line bg-surface px-6">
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
          className="h-9 w-full rounded-lg border border-line bg-page pr-14 pl-9 text-sm placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
        />
        <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-line bg-surface px-1.5 text-[11px] text-muted">
          Ctrl K
        </kbd>
      </form>

      <div className="ml-auto flex items-center gap-3">
        {me && (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
              moved ? "bg-pending-bg text-pending" : "bg-page text-muted",
            )}
            title={moved ? `Demo clock moved ${me.clock.offsetDays > 0 ? "+" : ""}${me.clock.offsetDays} days` : "Today"}
          >
            <CalendarClock className="size-3.5" aria-hidden />
            {moved && <span>Simulated:</span>}
            {formatDate(me.clock.now)}
          </span>
        )}

        <Link
          href="/dashboard"
          className="relative rounded-lg p-2 text-muted hover:bg-page hover:text-ink"
          aria-label={`Notifications${me?.badges.alerts ? `, ${me.badges.alerts} open` : ""}`}
        >
          <Bell className="size-5" aria-hidden />
          {me?.badges.alerts ? (
            <span className="absolute top-1 right-1 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] leading-4 font-semibold text-white">
              {me.badges.alerts > 99 ? "99+" : me.badges.alerts}
            </span>
          ) : null}
        </Link>

        {me && (
          <div className="flex items-center gap-3 border-l border-line pl-3">
            <div className="text-right leading-tight">
              <p className="text-sm font-medium">{me.user.name}</p>
              <p className="text-xs text-muted">{roleLabel[me.user.role]}</p>
            </div>
            {(me.user.bureau || me.user.region) && (
              <span
                className="rounded-md bg-accent-soft px-2 py-1 text-xs font-semibold text-accent"
                title={me.user.bureau?.name ?? me.user.region?.name}
              >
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
