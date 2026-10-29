import { prisma } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import { OFFICER_ROLES, type CurrentUser } from "@/lib/auth";
import { now } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { raiseAlerts, resolveAlerts } from "@/lib/services/alerts";
import { executeHeldAction } from "@/lib/services/cases";

// Observer final actions held for the lead bureau (Lead Bureau Protocol). The lead bureau
// acknowledges or rejects; senior management can override. Every step is logged.

const TX_OPTIONS = { timeout: 15_000 };

async function loadPending(user: CurrentUser, id: string) {
  assertId(id, "Request");
  const ack = await prisma.ackRequest.findUnique({
    where: { id },
    include: {
      group: { select: { id: true, leadBureauId: true, institutionId: true } },
      case: { select: { caseNo: true, bureauId: true } },
    },
  });
  if (!ack) throw errors.notFound("Request");
  if (ack.status !== "PENDING") throw errors.conflict("ALREADY_DECIDED", "This request has already been decided.");
  const isLead = OFFICER_ROLES.includes(user.role) && Boolean(ack.group.leadBureauId) && user.bureau?.id === ack.group.leadBureauId;
  if (!isLead && user.role !== "SENIOR_MANAGEMENT") {
    throw errors.forbidden("Only the lead bureau or senior management can decide on this request.");
  }
  return { ack, override: !isLead };
}

export async function approveAck(user: CurrentUser, id: string, remarks?: string) {
  const { ack, override } = await loadPending(user, id);
  return prisma.$transaction(async (tx) => {
    const at = await now();
    // Claim the request first so two officers cannot both run it.
    const claimed = await tx.ackRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: override ? "OVERRIDDEN" : "APPROVED", decidedById: user.id, decidedAt: at },
    });
    if (claimed.count === 0) throw errors.conflict("ALREADY_DECIDED", "This request has already been decided.");

    const updated = await executeHeldAction(tx, ack, user);
    await resolveAlerts(tx, { dedupeKey: `ack:${id}` });
    await logEvent(tx, {
      type: override ? "ACK_OVERRIDDEN" : "ACK_APPROVED",
      caseId: ack.caseId,
      institutionId: ack.group.institutionId,
      actorId: user.id,
      bureauId: user.bureau?.id ?? null,
      remarks: remarks ?? `${ack.action === "DISPOSE" ? "Disposal" : "Transfer"} acknowledged${override ? " by senior management" : " by the lead bureau"}.`,
      payload: { groupId: ack.groupId, ackRequestId: id },
      at,
    });
    return { id, status: override ? "OVERRIDDEN" : "APPROVED", caseStatus: updated.status };
  }, TX_OPTIONS);
}

export async function rejectAck(user: CurrentUser, id: string, remarks?: string) {
  const { ack } = await loadPending(user, id);
  if (!remarks) throw errors.badRequest("Say why, so the other bureau knows what to do next.", { remarks: "Add a reason" });
  return prisma.$transaction(async (tx) => {
    const at = await now();
    const claimed = await tx.ackRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "REJECTED", decidedById: user.id, decidedAt: at },
    });
    if (claimed.count === 0) throw errors.conflict("ALREADY_DECIDED", "This request has already been decided.");
    await resolveAlerts(tx, { dedupeKey: `ack:${id}` });
    await tx.case.update({ where: { id: ack.caseId }, data: { lastActionAt: at, lastActionText: `Lead bureau did not agree: ${remarks}` } });
    await raiseAlerts(tx, [
      {
        type: "ACK_REQUEST",
        level: "INFO",
        dedupeKey: `ack-rejected:${id}`,
        caseId: ack.caseId,
        groupId: ack.groupId,
        bureauId: ack.case.bureauId,
        message: `The lead bureau did not agree to ${ack.action === "DISPOSE" ? "dispose" : "transfer"} ${ack.case.caseNo}: ${remarks}`,
      },
    ]);
    await logEvent(tx, {
      type: "ACK_REJECTED",
      caseId: ack.caseId,
      institutionId: ack.group.institutionId,
      actorId: user.id,
      bureauId: user.bureau?.id ?? null,
      remarks,
      payload: { groupId: ack.groupId, ackRequestId: id },
      at,
    });
    return { id, status: "REJECTED" };
  }, TX_OPTIONS);
}
