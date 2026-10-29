import type { Prisma } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import { OFFICER_ROLES, type CurrentUser } from "@/lib/auth";
import { now } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { normalizeName } from "@/lib/engines/matching/normalize";
import { getSetting } from "@/lib/services/settings";
import { resolveAlerts } from "@/lib/services/alerts";

// Overlap inbox. Officers decide (rule 1): nothing is linked until someone presses Link.

const TX_OPTIONS = { timeout: 15_000 };

const caseSummary = {
  select: {
    id: true, caseNo: true, status: true, rawInstitutionName: true, subject: true, receivedOn: true, category: true,
    bureauId: true, groupId: true,
    bureau: { select: { id: true, code: true, name: true } },
    assignedTo: { select: { name: true } },
    fingerprint: { select: { issueType: true, course: true, amount: true, remedy: true, year: true } },
    institution: { select: { regionId: true } },
  },
} satisfies { select: Prisma.CaseSelect };

type CaseSummary = Prisma.CaseGetPayload<typeof caseSummary>;

/** Involved bureaus, the involved region, or senior management may decide (roles table). */
function mayDecide(user: CurrentUser, cases: (CaseSummary | null)[]) {
  if (user.role === "SENIOR_MANAGEMENT") return true;
  const present = cases.filter((c): c is CaseSummary => c !== null);
  if (OFFICER_ROLES.includes(user.role)) return present.some((c) => c.bureauId === user.bureau?.id);
  if (user.role === "REGIONAL_OFFICER") return present.some((c) => c.institution?.regionId === user.region?.id);
  return false;
}

export async function listSuggestions(
  user: CurrentUser,
  q: { type?: "DUPLICATE" | "OVERLAP" | "BRIDGE" | "FALSE_CLOSURE"; status: "PENDING" | "LINKED" | "NOT_RELATED"; caseId?: string },
) {
  const rows = await prisma.suggestion.findMany({
    where: {
      status: q.status,
      ...(q.type ? { type: q.type } : {}),
      ...(q.caseId ? { OR: [{ caseAId: q.caseId }, { caseBId: q.caseId }] } : {}),
    },
    include: {
      caseA: caseSummary,
      caseB: caseSummary,
      institution: { select: { id: true, name: true, permanentId: true, district: true, pincode: true } },
      decidedBy: { select: { name: true } },
    },
    orderBy: [{ confidence: "desc" }, { createdAt: "desc" }],
    take: 100,
  });
  const counts = await prisma.suggestion.groupBy({ by: ["type"], where: { status: q.status }, _count: true });
  return {
    counts: Object.fromEntries(counts.map((c) => [c.type, c._count])),
    rows: rows.map((s) => ({ ...s, canDecide: s.status === "PENDING" && mayDecide(user, [s.caseA, s.caseB]) })),
  };
}

async function loadPending(tx: Tx, user: CurrentUser, id: string) {
  assertId(id, "Suggestion");
  await tx.$queryRaw`select id from suggestions where id = ${id}::uuid for update`;
  const s = await tx.suggestion.findUnique({ where: { id }, include: { caseA: caseSummary, caseB: caseSummary } });
  if (!s) throw errors.notFound("Suggestion");
  if (s.status !== "PENDING") throw errors.conflict("ALREADY_DECIDED", "Someone has already decided on this suggestion.");
  if (!mayDecide(user, [s.caseA, s.caseB])) {
    throw errors.forbidden("Only the bureaus involved or senior management can decide on this suggestion.");
  }
  return s;
}

/**
 * Default lead: the Regulation Bureau if regulatory action has started on one of its cases,
 * otherwise the bureau with the earliest case. Senior management confirms (phase 3).
 */
async function proposeLead(tx: Tx, groupId: string) {
  const cases = await tx.case.findMany({
    where: { groupId },
    orderBy: { receivedOn: "asc" },
    select: { bureauId: true, status: true, bureau: { select: { code: true } } },
  });
  const rbActive = cases.find((c) => c.bureau.code === "RB" && ["UNDER_PROCESS", "AWAITING_REPLY", "REOPENED"].includes(c.status));
  return (rbActive ?? cases[0])?.bureauId ?? null;
}

export async function linkSuggestion(user: CurrentUser, id: string, remarks?: string) {
  return prisma.$transaction(async (tx) => {
    const s = await loadPending(tx, user, id);
    if (!s.caseB || !s.institutionId) throw errors.conflict("NOT_LINKABLE", "This suggestion has no second case to link.");
    const at = await now();
    const matching = await getSetting("matching", tx);

    // One group per set of linked cases; joining two groups merges them.
    const [a, b] = [s.caseA, s.caseB];
    let groupId = a.groupId ?? b.groupId;
    if (!groupId) {
      groupId = (await tx.caseGroup.create({ data: { institutionId: s.institutionId } })).id;
    } else if (a.groupId && b.groupId && a.groupId !== b.groupId) {
      await tx.case.updateMany({ where: { groupId: b.groupId }, data: { groupId: a.groupId } });
      await tx.caseGroup.update({ where: { id: b.groupId }, data: { status: "CLOSED" } });
      groupId = a.groupId;
    }
    for (const c of [a, b]) {
      const flags = await tx.case.findUniqueOrThrow({ where: { id: c.id }, select: { flags: true } });
      await tx.case.update({
        where: { id: c.id },
        data: { groupId, flags: [...new Set([...flags.flags, "LINKED"])] },
      });
    }

    const group = await tx.caseGroup.findUniqueOrThrow({ where: { id: groupId } });
    if (!group.leadConfirmedById) {
      await tx.caseGroup.update({ where: { id: groupId }, data: { leadBureauId: await proposeLead(tx, groupId) } });
    }

    // Alias learning: each spelling used in these complaints is remembered for future matches.
    const institution = await tx.institution.findUniqueOrThrow({ where: { id: s.institutionId } });
    const aliasesSaved: string[] = [];
    for (const c of [a, b]) {
      const normalizedAlias = normalizeName(c.rawInstitutionName, matching);
      if (!normalizedAlias || normalizedAlias === institution.normalizedName) continue;
      const created = await tx.institutionAlias.createMany({
        data: [{ institutionId: institution.id, alias: c.rawInstitutionName, normalizedAlias, confirmedById: user.id, fromCaseId: c.id }],
        skipDuplicates: true,
      });
      if (created.count) aliasesSaved.push(c.rawInstitutionName);
    }

    await tx.suggestion.update({ where: { id }, data: { status: "LINKED", decidedById: user.id, decidedAt: at } });
    await resolveAlerts(tx, { dedupeKey: { startsWith: `suggestion:${id}:` } });

    for (const [self, other] of [[a, b], [b, a]] as const) {
      await logEvent(tx, {
        type: "LINKED",
        caseId: self.id,
        institutionId: s.institutionId,
        actorId: user.id,
        bureauId: user.bureau?.id ?? null,
        remarks: remarks ?? `Linked with ${other.caseNo}.`,
        payload: { suggestionId: id, groupId, otherCaseId: other.id, aliasesSaved },
        at,
      });
    }
    return { groupId, aliasesSaved };
  }, TX_OPTIONS);
}

export async function dismissSuggestion(user: CurrentUser, id: string, remarks?: string) {
  return prisma.$transaction(async (tx) => {
    const s = await loadPending(tx, user, id);
    const at = await now();
    await tx.suggestion.update({ where: { id }, data: { status: "NOT_RELATED", decidedById: user.id, decidedAt: at } });
    await resolveAlerts(tx, { dedupeKey: { startsWith: `suggestion:${id}:` } });
    for (const [self, other] of [[s.caseA, s.caseB], [s.caseB, s.caseA]] as const) {
      if (!self) continue;
      await logEvent(tx, {
        type: "NOT_RELATED",
        caseId: self.id,
        institutionId: s.institutionId,
        actorId: user.id,
        bureauId: user.bureau?.id ?? null,
        remarks: remarks ?? (other ? `Marked not related to ${other.caseNo}.` : "Suggestion marked not related."),
        payload: { suggestionId: id, otherCaseId: other?.id ?? null },
        at,
      });
    }
    return { ok: true };
  }, TX_OPTIONS);
}
