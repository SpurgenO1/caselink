import { prisma, type Tx } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import { OFFICER_ROLES, type CurrentUser } from "@/lib/auth";
import { now } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { findContradictions } from "@/lib/engines/coordination/contradiction";
import { defaultLead, groupFlags } from "@/lib/engines/coordination/lead";
import { buildNoteDraft } from "@/lib/engines/coordination/note";
import { normalizeName } from "@/lib/engines/matching/normalize";
import { raiseAlerts, resolveAlerts } from "@/lib/services/alerts";
import { getSetting } from "@/lib/services/settings";
import { roleLabel } from "@/lib/schemas";
import { formatDate } from "@/lib/utils";

// Case groups and the Lead Bureau Protocol. Officers propose a lead; senior management confirms
// or overrides. Every step is logged with payload.groupId, which also feeds the group's activity.

const TX_OPTIONS = { timeout: 15_000 };

// ---------- shared by linking (suggestions) and the bridge ----------

/** Keeps LINKED / OBSERVER flags in step with the group's members and lead. */
export async function syncGroupFlags(tx: Tx, groupId: string) {
  const group = await tx.caseGroup.findUniqueOrThrow({ where: { id: groupId } });
  const members = await tx.case.findMany({ where: { groupId }, select: { id: true, flags: true, bureauId: true } });
  for (const m of members) {
    const flags = groupFlags(m.flags, m.bureauId, group.leadBureauId);
    if (flags.join() !== m.flags.join()) await tx.case.update({ where: { id: m.id }, data: { flags } });
  }
}

async function proposeDefaultLead(tx: Tx, groupId: string) {
  const detection = await getSetting("detection", tx);
  const members = await tx.case.findMany({
    where: { groupId },
    select: { bureauId: true, status: true, receivedOn: true, bureau: { select: { code: true } } },
  });
  return defaultLead(
    members.map((m) => ({ bureauId: m.bureauId, bureauCode: m.bureau.code, status: m.status, receivedOn: m.receivedOn })),
    detection.regulatoryBureau,
  );
}

/**
 * Puts the cases in one group (creating or merging groups), proposes a lead unless one is
 * already confirmed, saves the spellings as aliases, and logs LINKED on each case.
 */
export async function linkIntoGroup(
  tx: Tx,
  actor: CurrentUser,
  opts: { institutionId: string; caseIds: string[]; at: Date; remarks?: string; suggestionId?: string; proposeLeadBureauId?: string },
) {
  const cases = await tx.case.findMany({
    where: { id: { in: opts.caseIds } },
    select: { id: true, caseNo: true, groupId: true, rawInstitutionName: true, institutionId: true },
  });
  const groupIds = [...new Set(cases.map((c) => c.groupId).filter((g): g is string => Boolean(g)))];
  let groupId = groupIds[0];
  if (!groupId) {
    groupId = (await tx.caseGroup.create({ data: { institutionId: opts.institutionId } })).id;
  }
  for (const other of groupIds.slice(1)) {
    await tx.case.updateMany({ where: { groupId: other }, data: { groupId } });
    await tx.ackRequest.updateMany({ where: { groupId: other }, data: { groupId } });
    await tx.caseGroup.update({ where: { id: other }, data: { status: "CLOSED" } });
  }
  await tx.case.updateMany({ where: { id: { in: opts.caseIds } }, data: { groupId } });

  const group = await tx.caseGroup.findUniqueOrThrow({ where: { id: groupId } });
  if (!group.leadConfirmedById) {
    const lead = opts.proposeLeadBureauId ?? group.leadBureauId ?? (await proposeDefaultLead(tx, groupId));
    await tx.caseGroup.update({ where: { id: groupId }, data: { leadBureauId: lead } });
  }
  await syncGroupFlags(tx, groupId);

  // Alias learning: each spelling used in these complaints is remembered for future matches.
  const matching = await getSetting("matching", tx);
  const institution = await tx.institution.findUniqueOrThrow({ where: { id: opts.institutionId } });
  const aliasesSaved: string[] = [];
  for (const c of cases) {
    const normalizedAlias = normalizeName(c.rawInstitutionName, matching);
    if (!normalizedAlias || normalizedAlias === institution.normalizedName || c.institutionId !== institution.id) continue;
    const created = await tx.institutionAlias.createMany({
      data: [{ institutionId: institution.id, alias: c.rawInstitutionName, normalizedAlias, confirmedById: actor.id, fromCaseId: c.id }],
      skipDuplicates: true,
    });
    if (created.count) aliasesSaved.push(c.rawInstitutionName);
  }

  for (const c of cases) {
    const others = cases.filter((o) => o.id !== c.id).map((o) => o.caseNo);
    await logEvent(tx, {
      type: "LINKED",
      caseId: c.id,
      institutionId: opts.institutionId,
      actorId: actor.id,
      bureauId: actor.bureau?.id ?? null,
      remarks: opts.remarks ?? `Linked with ${others.slice(0, 5).join(", ")}${others.length > 5 ? ` and ${others.length - 5} more` : ""}.`,
      payload: { suggestionId: opts.suggestionId ?? null, groupId, otherCaseIds: opts.caseIds.filter((x) => x !== c.id), aliasesSaved },
      at: opts.at,
    });
  }
  // Two cases that were already closed may disagree.
  await syncContradictions(tx, groupId, opts.at);
  return { groupId, aliasesSaved };
}

// ---------- reads ----------

type GroupMembers = { bureauId: string; institution: { regionId: string | null } | null }[];

function involved(user: CurrentUser, members: GroupMembers) {
  if (user.role === "SENIOR_MANAGEMENT") return true;
  if (OFFICER_ROLES.includes(user.role)) return members.some((m) => m.bureauId === user.bureau?.id);
  if (user.role === "REGIONAL_OFFICER") return members.some((m) => m.institution?.regionId === user.region?.id);
  return false;
}

export async function listGroups(user: CurrentUser) {
  void user;
  const groups = await prisma.caseGroup.findMany({
    where: { status: "OPEN" },
    include: {
      institution: { select: { id: true, name: true, permanentId: true } },
      leadBureau: { select: { code: true, name: true } },
      cases: { select: { id: true, status: true, bureau: { select: { code: true, name: true } } } },
      ackRequests: { where: { status: "PENDING" }, select: { id: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  return groups.map((g) => ({
    id: g.id,
    institution: g.institution,
    leadBureau: g.leadBureau,
    leadConfirmed: Boolean(g.leadConfirmedById),
    bureaus: [...new Map(g.cases.map((c) => [c.bureau.code, c.bureau])).values()],
    caseCount: g.cases.length,
    openCount: g.cases.filter((c) => c.status !== "DISPOSED").length,
    pendingAcks: g.ackRequests.length,
    updatedAt: g.updatedAt,
  }));
}

async function loadGroup(id: string) {
  assertId(id, "Group");
  const g = await prisma.caseGroup.findUnique({
    where: { id },
    include: {
      institution: { select: { id: true, name: true, permanentId: true, district: true, state: true, regionId: true } },
      leadBureau: { select: { id: true, code: true, name: true } },
      leadConfirmedBy: { select: { name: true } },
      cases: {
        orderBy: { receivedOn: "asc" },
        select: {
          id: true, caseNo: true, status: true, subject: true, receivedOn: true, bureauId: true, flags: true,
          bureau: { select: { id: true, code: true, name: true } },
          assignedTo: { select: { name: true } },
          institution: { select: { regionId: true } },
        },
      },
    },
  });
  if (!g) throw errors.notFound("Group");
  return g;
}

export async function getGroup(user: CurrentUser, id: string) {
  const g = await loadGroup(id);
  const [acks, notes, activity] = await Promise.all([
    prisma.ackRequest.findMany({
      where: { groupId: id },
      orderBy: { createdAt: "desc" },
      include: {
        case: { select: { id: true, caseNo: true, bureau: { select: { name: true } } } },
        requestedBy: { select: { name: true } },
        decidedBy: { select: { name: true } },
      },
    }),
    prisma.coordinationNote.findMany({
      where: { groupId: id },
      orderBy: { sentAt: "desc" },
      include: {
        fromBureau: { select: { code: true, name: true } },
        toBureau: { select: { code: true, name: true } },
        sentBy: { select: { name: true } },
      },
    }),
    prisma.caseEvent.findMany({
      where: { payload: { path: ["groupId"], equals: id } },
      orderBy: { seq: "desc" },
      take: 50,
      include: { actor: { select: { name: true } }, bureau: { select: { code: true } }, case: { select: { caseNo: true } } },
    }),
  ]);

  const isInvolved = involved(user, g.cases);
  const isLeadOfficer = Boolean(g.leadBureauId) && OFFICER_ROLES.includes(user.role) && user.bureau?.id === g.leadBureauId;
  const bureaus = [...new Map(g.cases.map((c) => [c.bureau.id, c.bureau])).values()];

  return {
    ...g,
    leadConfirmed: Boolean(g.leadConfirmedById),
    bureaus,
    ackRequests: acks,
    notes,
    activity,
    can: {
      proposeLead: isInvolved && user.role !== "SENIOR_MANAGEMENT" && !g.leadConfirmedById,
      confirmLead: user.role === "SENIOR_MANAGEMENT",
      decideAcks: isLeadOfficer || user.role === "SENIOR_MANAGEMENT",
      sendNote: isInvolved && Boolean(user.bureau) && bureaus.some((b) => b.id === user.bureau?.id),
    },
  };
}

// ---------- lead ----------

export async function proposeLead(user: CurrentUser, id: string, bureauId: string, remarks?: string) {
  const g = await loadGroup(id);
  if (!involved(user, g.cases) || user.role === "SENIOR_MANAGEMENT") {
    throw errors.forbidden("Only officers of the bureaus involved can propose a lead. Senior management confirms.");
  }
  if (g.leadConfirmedById) throw errors.conflict("LEAD_CONFIRMED", "The lead bureau is already confirmed. Ask senior management to change it.");
  if (!g.cases.some((c) => c.bureauId === bureauId)) throw errors.badRequest("The lead must be one of the bureaus involved.", { bureauId: "Not involved" });

  return prisma.$transaction(async (tx) => {
    const at = await now();
    const bureau = await tx.bureau.findUniqueOrThrow({ where: { id: bureauId } });
    await tx.caseGroup.update({ where: { id }, data: { leadBureauId: bureauId } });
    await syncGroupFlags(tx, id);
    await logEvent(tx, {
      type: "LEAD_PROPOSED",
      institutionId: g.institutionId,
      actorId: user.id,
      bureauId: user.bureau?.id ?? null,
      remarks: remarks ?? `${bureau.name} proposed as lead bureau.`,
      payload: { groupId: id, leadBureauId: bureauId },
      at,
    });
    return { leadBureauId: bureauId };
  }, TX_OPTIONS);
}

export async function confirmLead(user: CurrentUser, id: string, overrideBureauId?: string, remarks?: string) {
  if (user.role !== "SENIOR_MANAGEMENT") throw errors.forbidden("Only senior management confirms the lead bureau.");
  const g = await loadGroup(id);
  const leadId = overrideBureauId ?? g.leadBureauId;
  if (!leadId) throw errors.badRequest("No lead has been proposed yet. Choose one.", { bureauId: "Choose a bureau" });
  if (!g.cases.some((c) => c.bureauId === leadId)) throw errors.badRequest("The lead must be one of the bureaus involved.", { bureauId: "Not involved" });

  return prisma.$transaction(async (tx) => {
    const at = await now();
    const bureau = await tx.bureau.findUniqueOrThrow({ where: { id: leadId } });
    const overridden = Boolean(g.leadBureauId && g.leadBureauId !== leadId);
    await tx.caseGroup.update({ where: { id }, data: { leadBureauId: leadId, leadConfirmedById: user.id } });
    await syncGroupFlags(tx, id);
    await logEvent(tx, {
      type: "LEAD_CONFIRMED",
      institutionId: g.institutionId,
      actorId: user.id,
      remarks: remarks ?? `${bureau.name} ${overridden ? "set as lead bureau (overriding the proposal)" : "confirmed as lead bureau"}.`,
      payload: { groupId: id, leadBureauId: leadId, overridden },
      at,
    });
    return { leadBureauId: leadId, overridden };
  }, TX_OPTIONS);
}

// ---------- coordination notes ----------

async function noteFacts(user: CurrentUser, id: string, toBureauId?: string) {
  const g = await getGroup(user, id);
  if (!g.can.sendNote || !user.bureau) throw errors.forbidden("Only officers of the bureaus involved can write coordination notes.");
  const to = g.bureaus.find((b) => b.id === (toBureauId ?? g.bureaus.find((x) => x.id !== user.bureau!.id)?.id));
  if (!to || to.id === user.bureau.id) throw errors.badRequest("Choose another bureau in this group.", { toBureauId: "Choose a bureau" });

  const suggestions = await prisma.suggestion.findMany({
    where: { status: "LINKED", OR: [{ caseAId: { in: g.cases.map((c) => c.id) } }, { caseBId: { in: g.cases.map((c) => c.id) } }] },
    select: { reasons: true },
  });
  const reasons = [
    ...new Set(
      suggestions.flatMap((s) => (s.reasons as { signal: string; detail: string }[]).filter((r) => r.signal !== "bureau").map((r) => r.detail)),
    ),
  ];
  return { g, to, reasons };
}

export async function getNoteDraft(user: CurrentUser, id: string, toBureauId?: string) {
  const { g, to, reasons } = await noteFacts(user, id, toBureauId);
  const body = buildNoteDraft({
    date: formatDate(await now()),
    from: { name: user.bureau!.name, code: user.bureau!.code },
    to: { name: to.name, code: to.code },
    institution: g.institution,
    cases: g.cases.map((c) => ({ caseNo: c.caseNo, bureauName: c.bureau.name, status: c.status, subject: c.subject })),
    reasons,
    lead: g.leadBureau ? { name: g.leadBureau.name, confirmed: g.leadConfirmed } : null,
    pendingAcks: g.ackRequests
      .filter((a) => a.status === "PENDING")
      .map((a) => ({ caseNo: a.case.caseNo, action: a.action === "DISPOSE" ? "Dispose" : "Transfer", requestedBy: a.requestedBy.name })),
    sender: { name: user.name, role: roleLabel[user.role] },
  });
  return { toBureauId: to.id, body };
}

export async function sendNote(user: CurrentUser, id: string, toBureauId: string, body: string) {
  const { g, to } = await noteFacts(user, id, toBureauId);
  return prisma.$transaction(async (tx) => {
    const at = await now();
    const note = await tx.coordinationNote.create({
      data: { groupId: id, fromBureauId: user.bureau!.id, toBureauId: to.id, body, sentById: user.id, sentAt: at },
    });
    await raiseAlerts(tx, [
      {
        type: "COORDINATION_NOTE",
        level: "INFO",
        dedupeKey: `note:${note.id}`,
        groupId: id,
        bureauId: to.id,
        message: `Coordination note from ${user.bureau!.name} about ${g.institution.name}.`,
      },
    ]);
    await logEvent(tx, {
      type: "NOTE_SENT",
      institutionId: g.institutionId,
      actorId: user.id,
      bureauId: user.bureau!.id,
      remarks: `Coordination note sent to ${to.name}.`,
      payload: { groupId: id, noteId: note.id, toBureauId: to.id },
      at,
    });
    return note;
  }, TX_OPTIONS);
}

export async function getNote(user: CurrentUser, groupId: string, noteId: string) {
  assertId(noteId, "Note");
  const g = await loadGroup(groupId);
  if (!involved(user, g.cases) && user.role !== "ADMIN") throw errors.forbidden();
  const note = await prisma.coordinationNote.findFirst({
    where: { id: noteId, groupId },
    include: { fromBureau: { select: { name: true } }, toBureau: { select: { name: true } }, sentBy: { select: { name: true } } },
  });
  if (!note) throw errors.notFound("Note");
  // Reading a note addressed to your bureau clears its alert.
  if (user.bureau?.id === note.toBureauId) {
    await resolveAlerts(prisma, { dedupeKey: `note:${note.id}` });
  }
  return note;
}

/**
 * Contradiction check for a whole group: every pair of disposed members with opposite outcomes
 * gets the CONTRADICTION flag and an alert to the lead bureau and both bureaus. Recomputed after
 * every disposal or reopening in the group, so a reopened case clears it again.
 */
export async function syncContradictions(tx: Tx, groupId: string, at: Date) {
  const group = await tx.caseGroup.findUniqueOrThrow({ where: { id: groupId }, select: { leadBureauId: true, institutionId: true } });
  const members = await tx.case.findMany({
    where: { groupId },
    select: { id: true, caseNo: true, bureauId: true, status: true, outcomeType: true, flags: true, bureau: { select: { name: true } } },
  });
  const disposed = members
    .filter((m) => m.status === "DISPOSED")
    .map((m) => ({ id: m.id, caseNo: m.caseNo, bureauId: m.bureauId, bureauName: m.bureau.name, outcomeType: m.outcomeType }));
  const found = findContradictions(disposed);
  const involved = new Set(found.flatMap((c) => [c.a.id, c.b.id]));

  for (const m of members) {
    const has = m.flags.includes("CONTRADICTION");
    if (has === involved.has(m.id)) continue;
    await tx.case.update({
      where: { id: m.id },
      data: { flags: has ? m.flags.filter((f) => f !== "CONTRADICTION") : [...m.flags, "CONTRADICTION"] },
    });
  }

  const wanted = new Set<string>();
  for (const c of found) {
    const pair = [c.a.id, c.b.id].sort().join(":");
    const bureaus = [...new Set([group.leadBureauId, c.a.bureauId, c.b.bureauId].filter((b): b is string => Boolean(b)))];
    // Closed the opposite way again after a reopening: bring back the alerts that were resolved.
    const reopened = await tx.alert.updateMany({
      where: { dedupeKey: { in: bureaus.map((b) => `contradiction:${pair}:${b}`) }, status: "RESOLVED" },
      data: { status: "OPEN", resolvedAt: null, message: `Linked cases were closed with opposite outcomes: ${c.detail}.` },
    });
    const fresh = reopened.count + await raiseAlerts(
      tx,
      bureaus.map((bureauId) => {
        const dedupeKey = `contradiction:${pair}:${bureauId}`;
        wanted.add(dedupeKey);
        return {
          type: "CONTRADICTION" as const,
          level: "WARNING" as const,
          dedupeKey,
          groupId,
          caseId: bureauId === c.b.bureauId ? c.b.id : c.a.id,
          bureauId,
          message: `Linked cases were closed with opposite outcomes: ${c.detail}.`,
        };
      }),
    );
    if (fresh) {
      for (const id of [c.a.id, c.b.id]) {
        await logEvent(tx, {
          type: "CONTRADICTION_FOUND",
          caseId: id,
          institutionId: group.institutionId,
          remarks: `Opposite outcomes on linked cases: ${c.detail}.`,
          payload: { groupId, otherCaseId: id === c.a.id ? c.b.id : c.a.id },
          at,
        });
      }
    }
  }
  // Clear contradiction alerts that no longer hold (a case was reopened).
  const stale = await tx.alert.findMany({ where: { groupId, status: "OPEN", dedupeKey: { startsWith: "contradiction:" } }, select: { id: true, dedupeKey: true } });
  const gone = stale.filter((s) => !wanted.has(s.dedupeKey)).map((s) => s.id);
  if (gone.length) await resolveAlerts(tx, { id: { in: gone } });
  return found;
}
