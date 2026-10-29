import type { AlertLevel, AlertType, Prisma } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { daysBetween, now, toDateOnly } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { computeNextAction } from "@/lib/engines/sla/next-action";
import { scanBridge } from "@/lib/services/bridge";
import { getSetting, setSetting } from "@/lib/services/settings";
import { EscalationStep, statusLabel } from "@/lib/schemas";
import { formatDate } from "@/lib/utils";

// The SLA check (blueprint "The SLA check"). One pass does every timed job:
//  1. open cases nearing or past their SLA date (by clock.now())
//  2. the right alert, once each (alerts.dedupe_key is unique)
//  3. orphan transfers, ping-pong paths and stale acknowledgement requests
//  4. the bridge scan
//  5. each open case's next action
//  6. resolves alerts whose condition has cleared, and logs every alert raised or resolved
// It works out the whole desired state each run, so moving the demo clock back clears things too.
// Runs hourly (pg_cron -> /api/v1/jobs/sla-check), from Admin, and after every clock change.

/** Alert keys owned by this check. Other alerts (overlaps, notes…) are left alone. */
const OWNED = ["sla-warn:", "sla-breach:", "escalation:", "stale:", "orphan:", "pingpong:", "ack-stale:"];
/** Flags owned by this check; the rest (LINKED, OBSERVER, DOUBTFUL_CLOSURE) are left alone. */
const OWNED_FLAGS = ["BEYOND_SLA", "ESCALATED", "ORPHAN", "PING_PONG"];

type Desired = {
  dedupeKey: string;
  type: AlertType;
  level: AlertLevel;
  message: string;
  caseId?: string;
  groupId?: string;
  bureauId?: string;
  userId?: string;
};
type Recipient = { userId?: string; bureauId?: string };

export type CheckSummary = {
  ranAt: string;
  openCases: number;
  raised: number;
  reopened: number;
  resolved: number;
  flagsChanged: number;
  bridgeSuggestions: number;
};

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const recipientKey = (r: Recipient) => (r.userId ? `u:${r.userId}` : `b:${r.bureauId}`);

/** Bureaus a case has been in, in order, from its transfers. */
export function transferPath(transfers: { fromBureauId: string; toBureauId: string }[]): string[] {
  if (!transfers.length) return [];
  return [transfers[0].fromBureauId, ...transfers.map((t) => t.toBureauId)];
}

/** A → B → A, or too many transfers. */
export function isPingPong(path: string[], transferCount: number, limit: number): boolean {
  if (transferCount >= limit) return true;
  return path.some((b, i) => path.indexOf(b) < i - 1);
}

export async function runChecks(): Promise<CheckSummary> {
  const at = await now();
  const today = toDateOnly(at);
  const detection = await getSetting("detection");

  return prisma.$transaction(
    async (tx) => {
      const [rules, seniors, bureaus, cases, acks] = await Promise.all([
        tx.slaRule.findMany(),
        tx.user.findMany({ where: { role: "SENIOR_MANAGEMENT", isActive: true }, select: { id: true, bureauId: true } }),
        tx.bureau.findMany({ select: { id: true, code: true, name: true } }),
        tx.case.findMany({
          where: { status: { not: "DISPOSED" } },
          include: {
            bureau: { select: { name: true } },
            assignedTo: { select: { name: true } },
            transfers: { orderBy: { sentAt: "asc" } },
            ackRequests: { where: { status: "PENDING" }, select: { id: true } },
            group: { select: { leadBureau: { select: { name: true } } } },
          },
        }),
        tx.ackRequest.findMany({
          where: { status: "PENDING" },
          include: { case: { select: { caseNo: true } }, group: { select: { leadBureau: { select: { name: true } } } } },
        }),
      ]);

      const bureauName = new Map(bureaus.map((b) => [b.id, b.name]));
      const ruleFor = (bureauId: string, category: string) =>
        rules.find((r) => r.bureauId === bureauId && r.category === category) ?? rules.find((r) => r.bureauId === bureauId && r.category === null);
      const topSeniors = seniors.filter((s) => !s.bureauId);
      const seniorRecipients: Recipient[] = (topSeniors.length ? topSeniors : seniors).map((s) => ({ userId: s.id }));
      const headsOf = (bureauId: string): Recipient[] => {
        const heads = seniors.filter((s) => s.bureauId === bureauId);
        return heads.length ? heads.map((h) => ({ userId: h.id })) : [{ bureauId }];
      };
      const levelRecipients = (to: EscalationStep["to"], c: (typeof cases)[number]): Recipient[] =>
        to === "assigned officer"
          ? [c.assignedToId ? { userId: c.assignedToId } : { bureauId: c.bureauId }]
          : to === "bureau head"
            ? headsOf(c.bureauId)
            : seniorRecipients;

      const desired: Desired[] = [];
      const add = (base: Omit<Desired, "dedupeKey" | "userId" | "bureauId">, key: string, to: Recipient[]) => {
        for (const r of to) desired.push({ ...base, ...r, dedupeKey: `${key}:${recipientKey(r)}` });
      };
      const flagUpdates: { id: string; flags: string[] }[] = [];
      const nextActions: { id: string; value: Prisma.InputJsonValue }[] = [];

      for (const c of cases) {
        const owned = new Set<string>();
        const rule = ruleFor(c.bureauId, c.category);
        const officer = levelRecipients("assigned officer", c);

        // 1-2. SLA: reminder before the date, breach after it, then the escalation ladder.
        if (c.slaDueOn && rule) {
          const left = daysBetween(today, c.slaDueOn);
          if (left >= 0 && left <= rule.warnBeforeDays) {
            add(
              { type: "SLA_WARNING", level: "INFO", caseId: c.id, message: `${c.caseNo} is due ${left === 0 ? "today" : `in ${plural(left, "day")}`} (${formatDate(c.slaDueOn)}).` },
              `sla-warn:${c.id}`,
              officer,
            );
          }
          if (left < 0) {
            const late = -left;
            owned.add("BEYOND_SLA");
            add(
              { type: "SLA_BREACH", level: "WARNING", caseId: c.id, message: `${c.caseNo} is past its SLA date by ${plural(late, "day")} (${statusLabel[c.status].toLowerCase()}).` },
              `sla-breach:${c.id}`,
              [...officer, ...headsOf(c.bureauId)],
            );
            const ladder = EscalationStep.array().safeParse(rule.escalation);
            for (const step of ladder.success ? ladder.data : []) {
              if (step.to === "assigned officer" || late < step.afterDays) continue;
              owned.add("ESCALATED");
              add(
                {
                  type: "ESCALATION",
                  level: "CRITICAL",
                  caseId: c.id,
                  message: `Escalated to ${step.to}: ${c.caseNo} (${c.bureau.name}) is ${plural(late, "day")} past its SLA date.`,
                },
                `escalation:${c.id}:${step.to.replace(/\s/g, "-")}`,
                levelRecipients(step.to, c),
              );
            }
          }
        }

        // Pending reminder: assigned but nobody has acted for a while.
        if (c.status === "ASSIGNED" && c.lastActionAt && daysBetween(c.lastActionAt, at) >= detection.staleAssignedDays) {
          add(
            { type: "PENDING", level: "INFO", caseId: c.id, message: `${c.caseNo} was assigned ${plural(daysBetween(c.lastActionAt, at), "day")} ago with no action yet.` },
            `stale:${c.id}`,
            officer,
          );
        }

        // 3. Orphan: a transfer nobody accepted.
        const pending = c.transfers.find((t) => !t.acceptedAt);
        if (pending) {
          const waited = daysBetween(pending.sentAt, at);
          if (waited >= detection.orphanDays) {
            owned.add("ORPHAN");
            add(
              {
                type: "ORPHAN",
                level: "WARNING",
                caseId: c.id,
                message: `${c.caseNo} was sent to ${bureauName.get(pending.toBureauId)} ${plural(waited, "day")} ago and nobody has accepted it.`,
              },
              `orphan:${pending.id}`,
              [{ bureauId: pending.fromBureauId }, ...seniorRecipients],
            );
          }
        }

        // 3. Ping-pong: back to a bureau it already left, or too many transfers.
        const path = transferPath(c.transfers);
        if (isPingPong(path, c.transfers.length, detection.pingPongTransfers)) {
          owned.add("PING_PONG");
          const transit = c.transfers.reduce((sum, t) => sum + daysBetween(t.sentAt, t.acceptedAt ?? at), 0);
          add(
            {
              type: "PING_PONG",
              level: "WARNING",
              caseId: c.id,
              message: `${c.caseNo} has moved ${path.map((b) => bureaus.find((x) => x.id === b)?.code).join(" → ")} (${plural(transit, "day")} in transit).`,
            },
            `pingpong:${c.id}`,
            seniorRecipients,
          );
        }

        const flags = [...c.flags.filter((f) => !OWNED_FLAGS.includes(f)), ...OWNED_FLAGS.filter((f) => owned.has(f))];
        if ([...flags].sort().join() !== [...c.flags].sort().join()) flagUpdates.push({ id: c.id, flags });

        // 5. Next action, stored for reports (screens also compute it live).
        const next = computeNextAction(
          {
            status: c.status,
            flags,
            slaDueOn: c.slaDueOn,
            lastActionAt: c.lastActionAt,
            bureauName: c.bureau.name,
            assigneeName: c.assignedTo?.name ?? null,
            pendingTransfer: pending ? { sentAt: pending.sentAt, toBureauName: bureauName.get(pending.toBureauId) ?? "" } : null,
            pendingAck: c.ackRequests.length ? { leadBureauName: c.group?.leadBureau?.name ?? "Lead bureau" } : null,
          },
          at,
          detection,
        );
        if (JSON.stringify(next) !== JSON.stringify(c.nextAction)) nextActions.push({ id: c.id, value: next });
      }

      // 3. Acknowledgement requests the lead bureau has sat on.
      for (const a of acks) {
        const waited = daysBetween(a.createdAt, at);
        if (waited < detection.staleAckDays) continue;
        add(
          {
            type: "ACK_REQUEST",
            level: "WARNING",
            caseId: a.caseId,
            groupId: a.groupId,
            message: `${a.group.leadBureau?.name ?? "The lead bureau"} has not acknowledged the request on ${a.case.caseNo} for ${plural(waited, "day")}.`,
          },
          `ack-stale:${a.id}`,
          seniorRecipients,
        );
      }

      // 4. Bridge.
      const bridgeSuggestions = await scanBridge(tx, detection, at);

      // 6. Apply: raise new, reopen cleared-then-true-again, resolve cleared.
      const existing = await tx.alert.findMany({ where: { OR: OWNED.map((p) => ({ dedupeKey: { startsWith: p } })) } });
      const byKey = new Map(existing.map((e) => [e.dedupeKey, e]));
      const wanted = new Set(desired.map((d) => d.dedupeKey));
      let raised = 0;
      let reopened = 0;
      let resolved = 0;

      for (const d of desired) {
        const e = byKey.get(d.dedupeKey);
        if (!e) {
          await tx.alert.create({ data: d });
          raised++;
          await logAlert(tx, "ALERT_RAISED", d, at);
        } else if (e.status === "RESOLVED") {
          await tx.alert.update({ where: { id: e.id }, data: { status: "OPEN", resolvedAt: null, message: d.message, level: d.level } });
          reopened++;
          await logAlert(tx, "ALERT_RAISED", d, at);
        } else if (e.message !== d.message) {
          await tx.alert.update({ where: { id: e.id }, data: { message: d.message } });
        }
      }
      for (const e of existing) {
        if (e.status !== "OPEN" || wanted.has(e.dedupeKey)) continue;
        await tx.alert.update({ where: { id: e.id }, data: { status: "RESOLVED", resolvedAt: at } });
        resolved++;
        await logAlert(tx, "ALERT_RESOLVED", e, at);
      }

      for (const f of flagUpdates) await tx.case.update({ where: { id: f.id }, data: { flags: f.flags } });
      for (const n of nextActions) await tx.case.update({ where: { id: n.id }, data: { nextAction: n.value } });

      await setSetting("last_sla_run_at", at.toISOString(), tx);
      return {
        ranAt: at.toISOString(),
        openCases: cases.length,
        raised,
        reopened,
        resolved,
        flagsChanged: flagUpdates.length,
        bridgeSuggestions,
      };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

async function logAlert(
  tx: Tx,
  type: "ALERT_RAISED" | "ALERT_RESOLVED",
  a: { type: AlertType; dedupeKey: string; message: string; caseId?: string | null; groupId?: string | null },
  at: Date,
) {
  await logEvent(tx, {
    type,
    caseId: a.caseId ?? null,
    remarks: type === "ALERT_RAISED" ? a.message : `Cleared: ${a.message}`,
    payload: { alertType: a.type, dedupeKey: a.dedupeKey, ...(a.groupId ? { groupId: a.groupId } : {}) },
    at,
  });
}
