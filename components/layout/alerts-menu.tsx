"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  Clock,
  GitMerge,
  Info,
  Layers,
  Mail,
  Repeat,
  Scale,
  SearchCheck,
  ShieldAlert,
  Unplug,
  X,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { selfClearingAlertPrefixes, type AlertType } from "@/lib/schemas";
import { cn, formatDateTime } from "@/lib/utils";

export type AlertRow = {
  id: string;
  type: AlertType;
  level: "INFO" | "WARNING" | "CRITICAL";
  message: string;
  dedupeKey: string;
  createdAt: string;
  case: { id: string; caseNo: string } | null;
  group: { id: string } | null;
};

export const ALERT_META: Record<AlertType, { label: string; icon: LucideIcon }> = {
  OVERLAP: { label: "Overlap", icon: GitMerge },
  DUPLICATE: { label: "Possible duplicate", icon: GitMerge },
  PENDING: { label: "Pending", icon: Clock },
  SLA_WARNING: { label: "Due soon", icon: Clock },
  SLA_BREACH: { label: "SLA breach", icon: AlertTriangle },
  ESCALATION: { label: "Escalation", icon: ShieldAlert },
  ORPHAN: { label: "Transfer not accepted", icon: Unplug },
  PING_PONG: { label: "Ping-pong", icon: Repeat },
  FALSE_CLOSURE: { label: "Doubtful closure", icon: AlertOctagon },
  BRIDGE: { label: "Systemic issue", icon: Layers },
  ACK_REQUEST: { label: "Acknowledgement", icon: Clock },
  COORDINATION_NOTE: { label: "Coordination note", icon: Mail },
  CONTRADICTION: { label: "Contradictory outcomes", icon: Scale },
  GENUINENESS: { label: "Needs verification", icon: SearchCheck },
};

const levelStyle = {
  CRITICAL: "text-danger",
  WARNING: "text-pending",
  INFO: "text-accent",
};

/** Where clicking an alert takes the officer. */
export function alertHref(a: AlertRow): string {
  if (["OVERLAP", "DUPLICATE", "BRIDGE", "FALSE_CLOSURE"].includes(a.type)) return "/overlaps";
  if ((a.type === "COORDINATION_NOTE" || a.type === "ACK_REQUEST") && a.group) return `/coordination/${a.group.id}`;
  if (a.case) return `/cases/${a.case.id}`;
  return "/dashboard";
}

export const canDismiss = (a: AlertRow) => !selfClearingAlertPrefixes.some((p) => a.dedupeKey.startsWith(p));

export function useMyAlerts(enabled = true) {
  return useQuery({
    queryKey: ["alerts"],
    queryFn: () => api<{ total: number; rows: AlertRow[] }>("/alerts"),
    refetchInterval: 30_000,
    enabled,
  });
}

export function AlertsMenu({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const { data, isLoading } = useMyAlerts(open);
  const dismiss = useMutation({
    mutationFn: (id: string) => api(`/alerts/${id}/dismiss`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["alerts"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
  });

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-lg p-2 text-muted hover:bg-page hover:text-ink"
        aria-label={`Notifications${count ? `, ${count} open` : ""}`}
        aria-expanded={open}
      >
        <Bell className="size-5" aria-hidden />
        {count ? (
          <span className="absolute top-1 right-1 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] leading-4 font-semibold text-white">
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </button>

      {open && (
        <div className="absolute right-0 z-20 mt-2 w-[min(26rem,calc(100vw-2rem))] overflow-hidden rounded-card border border-line bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold">Notifications</p>
            <p className="text-xs text-muted">{data ? `${data.total} open` : ""}</p>
          </div>
          <div className="max-h-[28rem] overflow-y-auto">
            {isLoading ? (
              <p className="p-4 text-sm text-muted">Loading…</p>
            ) : !data?.rows.length ? (
              <p className="flex items-center gap-2 p-4 text-sm text-muted">
                <Info className="size-4" aria-hidden /> Nothing needs you right now.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {data.rows.map((a) => {
                  const meta = ALERT_META[a.type];
                  const Icon = meta.icon;
                  return (
                    <li key={a.id} className="group flex gap-3 px-4 py-3 hover:bg-page">
                      <Icon className={cn("mt-0.5 size-4 shrink-0", levelStyle[a.level])} aria-hidden />
                      <Link href={alertHref(a)} onClick={() => setOpen(false)} className="min-w-0 flex-1">
                        <p className={cn("text-xs font-semibold", levelStyle[a.level])}>
                          {meta.label}
                          {a.level === "CRITICAL" && " · urgent"}
                        </p>
                        <p className="text-sm">{a.message}</p>
                        <p className="text-xs text-muted">{formatDateTime(a.createdAt)}</p>
                      </Link>
                      {canDismiss(a) && (
                        <button
                          onClick={() => dismiss.mutate(a.id)}
                          className="self-start rounded p-1 text-muted opacity-0 group-hover:opacity-100 hover:bg-line focus:opacity-100"
                          aria-label="Dismiss"
                          title="Dismiss"
                        >
                          <X className="size-3.5" aria-hidden />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <p className="border-t border-line px-4 py-2 text-xs text-muted">Deadline and transfer alerts clear themselves once the case is dealt with.</p>
        </div>
      )}
    </div>
  );
}
