import type { AlertLevel, AlertType, Prisma } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth";
import { now } from "@/lib/clock";
import { selfClearingAlertPrefixes } from "@/lib/schemas";

export type AlertInput = {
  type: AlertType;
  level: AlertLevel;
  /** One alert per key: raising the same key again does nothing. */
  dedupeKey: string;
  message: string;
  caseId?: string;
  groupId?: string;
  bureauId?: string;
  userId?: string;
};

/** Raises alerts once each; returns how many were new. */
export async function raiseAlerts(tx: Tx, alerts: AlertInput[]) {
  if (alerts.length === 0) return 0;
  const { count } = await tx.alert.createMany({ data: alerts, skipDuplicates: true });
  return count;
}

export async function resolveAlerts(tx: Tx, where: Prisma.AlertWhereInput) {
  const { count } = await tx.alert.updateMany({
    where: { ...where, status: "OPEN" },
    data: { status: "RESOLVED", resolvedAt: await now() },
  });
  return count;
}

/** Alerts addressed to this user, or to their bureau as a whole. */
export function myAlertsWhere(user: CurrentUser): Prisma.AlertWhereInput {
  return {
    status: "OPEN",
    OR: [{ userId: user.id }, ...(user.bureau ? [{ bureauId: user.bureau.id, userId: null }] : [])],
  };
}

export async function listMyAlerts(user: CurrentUser) {
  const where = myAlertsWhere(user);
  const [rows, total] = await Promise.all([
    prisma.alert.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      take: 50,
      include: { case: { select: { id: true, caseNo: true } }, group: { select: { id: true } } },
    }),
    prisma.alert.count({ where }),
  ]);
  const order = { CRITICAL: 0, WARNING: 1, INFO: 2 } as const;
  return { total, rows: rows.sort((a, b) => order[a.level] - order[b.level]) };
}


export async function dismissMyAlert(user: CurrentUser, id: string) {
  assertId(id, "Alert");
  const alert = await prisma.alert.findFirst({ where: { id, ...myAlertsWhere(user) } });
  if (!alert) throw errors.notFound("Alert");
  // Alerts the SLA check owns clear themselves; others (notes, duplicates…) the reader may dismiss.
  if (selfClearingAlertPrefixes.some((p) => alert.dedupeKey.startsWith(p))) {
    throw errors.conflict("SELF_CLEARING", "This alert clears itself once the case is dealt with.");
  }
  await resolveAlerts(prisma, { id });
  return { ok: true };
}
