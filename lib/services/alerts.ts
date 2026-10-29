import type { AlertLevel, AlertType, Prisma } from "@prisma/client";
import type { Tx } from "@/lib/db";
import { now } from "@/lib/clock";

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
