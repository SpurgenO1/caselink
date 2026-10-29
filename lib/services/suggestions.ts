import type { Prisma } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import { OFFICER_ROLES, type CurrentUser } from "@/lib/auth";
import { now } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { findClusters } from "@/lib/engines/coordination/bridge";
import { resolveAlerts } from "@/lib/services/alerts";
import { insertCase, reopenInTx } from "@/lib/services/cases";
import { linkIntoGroup } from "@/lib/services/groups";
import { getSetting } from "@/lib/services/settings";
import { categories, type SettingValue } from "@/lib/schemas";

// Overlap inbox. Officers decide (rule 1): nothing is linked, created or reopened until someone
// presses the button. Every decision is logged on the cases involved.

const TX_OPTIONS = { timeout: 30_000 };

const caseSummary = {
  select: {
    id: true, caseNo: true, status: true, rawInstitutionName: true, subject: true, receivedOn: true, category: true,
    bureauId: true, groupId: true, outcome: true, disposedOn: true,
    bureau: { select: { id: true, code: true, name: true } },
    assignedTo: { select: { name: true } },
    fingerprint: { select: { issueType: true, course: true, amount: true, remedy: true, year: true } },
    institution: { select: { regionId: true } },
  },
} satisfies { select: Prisma.CaseSelect };

type CaseSummary = Prisma.CaseGetPayload<typeof caseSummary>;
type SuggestionKind = "DUPLICATE" | "OVERLAP" | "BRIDGE" | "FALSE_CLOSURE";

/**
 * Who may decide (roles table): the bureaus involved, the involved region, or senior management.
 * A bridge belongs to the regulatory bureau; a doubtful closure to the bureau that disposed it.
 */
function mayDecide(user: CurrentUser, type: SuggestionKind, a: CaseSummary, b: CaseSummary | null, detection: SettingValue<"detection">) {
  if (user.role === "SENIOR_MANAGEMENT") return true;
  if (type === "BRIDGE") return OFFICER_ROLES.includes(user.role) && user.bureau?.code === detection.regulatoryBureau;
  const cases = type === "FALSE_CLOSURE" ? [b] : [a, b];
  const present = cases.filter((c): c is CaseSummary => c !== null);
  if (OFFICER_ROLES.includes(user.role)) return present.some((c) => c.bureauId === user.bureau?.id);
  if (user.role === "REGIONAL_OFFICER") return present.some((c) => c.institution?.regionId === user.region?.id);
  return false;
}

export async function listSuggestions(
  user: CurrentUser,
  q: { type?: SuggestionKind; status: "PENDING" | "LINKED" | "NOT_RELATED"; caseId?: string },
) {
  const [rows, counts, detection] = await Promise.all([
    prisma.suggestion.findMany({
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
    }),
    prisma.suggestion.groupBy({ by: ["type"], where: { status: q.status }, _count: true }),
    getSetting("detection"),
  ]);

  // A bridge card lists every complaint in its cluster.
  const at = await now();
  const withClusters = await Promise.all(
    rows.map(async (s) => {
      if (s.type !== "BRIDGE" || !s.institutionId) return { ...s, cluster: null };
      const issueType = (s.reasons as { issueType?: string }[]).find((r) => r.issueType)?.issueType;
      const [cluster] = issueType && s.status === "PENDING" ? await findClusters(prisma, detection, at, { institutionId: s.institutionId, issueType }) : [];
      const ids = cluster?.caseIds ?? [];
      const cases = ids.length
        ? await prisma.case.findMany({ where: { id: { in: ids } }, orderBy: { receivedOn: "desc" }, select: { id: true, caseNo: true, status: true, receivedOn: true } })
        : [];
      return { ...s, cluster: cases };
    }),
  );

  return {
    counts: Object.fromEntries(counts.map((c) => [c.type, c._count])),
    regulatoryBureau: detection.regulatoryBureau,
    rows: withClusters.map((s) => ({
      ...s,
      canDecide: s.status === "PENDING" && mayDecide(user, s.type, s.caseA, s.caseB, detection),
    })),
  };
}

async function loadPending(tx: Tx, user: CurrentUser, id: string, types?: SuggestionKind[]) {
  assertId(id, "Suggestion");
  await tx.$queryRaw`select id from suggestions where id = ${id}::uuid for update`;
  const s = await tx.suggestion.findUnique({ where: { id }, include: { caseA: caseSummary, caseB: caseSummary } });
  if (!s) throw errors.notFound("Suggestion");
  if (types && !types.includes(s.type)) throw errors.conflict("WRONG_TYPE", "This action does not apply to this suggestion.");
  if (s.status !== "PENDING") throw errors.conflict("ALREADY_DECIDED", "Someone has already decided on this suggestion.");
  const detection = await getSetting("detection", tx);
  if (!mayDecide(user, s.type, s.caseA, s.caseB, detection)) {
    throw errors.forbidden("Only the bureaus involved or senior management can decide on this suggestion.");
  }
  return { s, detection };
}

async function closeSuggestion(tx: Tx, user: CurrentUser, id: string, status: "LINKED" | "NOT_RELATED", at: Date, data: Prisma.SuggestionUncheckedUpdateInput = {}) {
  await tx.suggestion.update({ where: { id }, data: { ...data, status, decidedById: user.id, decidedAt: at } });
  await resolveAlerts(tx, { dedupeKey: { startsWith: `suggestion:${id}:` } });
}

/** Overlap or duplicate: put both cases in one group. */
export async function linkSuggestion(user: CurrentUser, id: string, remarks?: string) {
  return prisma.$transaction(async (tx) => {
    const { s } = await loadPending(tx, user, id, ["OVERLAP", "DUPLICATE"]);
    if (!s.caseB || !s.institutionId) throw errors.conflict("NOT_LINKABLE", "This suggestion has no second case to link.");
    const at = await now();
    const result = await linkIntoGroup(tx, user, {
      institutionId: s.institutionId,
      caseIds: [s.caseA.id, s.caseB.id],
      at,
      remarks,
      suggestionId: id,
    });
    await closeSuggestion(tx, user, id, "LINKED", at);
    return result;
  }, TX_OPTIONS);
}

/** "Not related" (or, for a doubtful closure, "genuinely new"): remembered, never suggested again. */
export async function dismissSuggestion(user: CurrentUser, id: string, remarks?: string) {
  return prisma.$transaction(async (tx) => {
    const { s } = await loadPending(tx, user, id);
    const at = await now();
    await closeSuggestion(tx, user, id, "NOT_RELATED", at);

    if (s.type === "FALSE_CLOSURE" && s.caseB) {
      const closed = await tx.case.findUniqueOrThrow({ where: { id: s.caseB.id }, select: { flags: true } });
      await tx.case.update({ where: { id: s.caseB.id }, data: { flags: closed.flags.filter((f) => f !== "DOUBTFUL_CLOSURE") } });
    }

    const label =
      s.type === "FALSE_CLOSURE" ? "Closure kept; the new complaint is genuinely new." :
      s.type === "BRIDGE" ? "Systemic case not needed." : null;
    for (const [self, other] of [[s.caseA, s.caseB], [s.caseB, s.caseA]] as const) {
      if (!self) continue;
      await logEvent(tx, {
        type: "NOT_RELATED",
        caseId: self.id,
        institutionId: s.institutionId,
        actorId: user.id,
        bureauId: user.bureau?.id ?? null,
        remarks: remarks ?? label ?? (other ? `Marked not related to ${other.caseNo}.` : "Suggestion marked not related."),
        payload: { suggestionId: id, type: s.type, otherCaseId: other?.id ?? null },
        at,
      });
    }
    return { ok: true };
  }, TX_OPTIONS);
}

/** Bridge: one click opens the systemic regulatory case with every complaint linked to it. */
export async function createBridgeCase(user: CurrentUser, id: string) {
  return prisma.$transaction(async (tx) => {
    const { s, detection } = await loadPending(tx, user, id, ["BRIDGE"]);
    if (!s.institutionId) throw errors.conflict("NOT_LINKABLE", "This suggestion has no institution.");
    const issueType = (s.reasons as { issueType?: string }[]).find((r) => r.issueType)?.issueType;
    const at = await now();
    const [cluster] = issueType ? await findClusters(tx, detection, at, { institutionId: s.institutionId, issueType }) : [];
    if (!cluster) throw errors.conflict("CLUSTER_GONE", "The complaints no longer meet the threshold. Nothing was created.");

    const [regulator, source, institution] = await Promise.all([
      tx.bureau.findUniqueOrThrow({ where: { code: detection.regulatoryBureau } }),
      tx.bureau.findUniqueOrThrow({ where: { code: detection.bridgeSourceBureau } }),
      tx.institution.findUniqueOrThrow({ where: { id: s.institutionId } }),
    ]);
    const members = await tx.case.findMany({ where: { id: { in: cluster.caseIds } }, orderBy: { receivedOn: "asc" }, select: { caseNo: true } });
    const category = categories.find((c) => c.toLowerCase() === cluster.issueType) ?? "Other";

    const created = await insertCase(tx, user, regulator, {
      institutionId: institution.id,
      rawInstitutionName: institution.name,
      receivedOn: at,
      source: "Suo motu",
      category,
      subject: `Systemic issue: ${cluster.count} ${cluster.issueType} complaints against ${institution.name}`,
      description:
        `Opened from the Grievance-to-Regulation Bridge. ${cluster.count} complaints to the ${source.name} about ` +
        `${cluster.issueType} were received within ${cluster.spanDays + 1} days, and there was no open ${regulator.name} case on ` +
        `this institution.\n\nComplaints: ${members.map((m) => m.caseNo).join(", ")}.`,
      institutionMatch: { method: "bridge", confidence: 100, level: "High", reasons: [{ signal: "bridge", detail: "Opened from a confirmed bridge suggestion" }] },
    }, { issueType: cluster.issueType, year: at.getUTCFullYear(), course: null, amount: null, remedy: "inspection" }, at, false);

    const result = await linkIntoGroup(tx, user, {
      institutionId: institution.id,
      caseIds: [created.id, ...cluster.caseIds],
      at,
      suggestionId: id,
      proposeLeadBureauId: regulator.id,
      remarks: `Linked to systemic case ${created.caseNo}.`,
    });
    await closeSuggestion(tx, user, id, "LINKED", at, { caseBId: created.id });
    return { caseId: created.id, caseNo: created.caseNo, groupId: result.groupId, linked: cluster.count };
  }, TX_OPTIONS);
}

/** Doubtful closure: reopen the disposed case and link it with the new complaint. */
export async function reopenDoubtfulClosure(user: CurrentUser, id: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    const { s } = await loadPending(tx, user, id, ["FALSE_CLOSURE"]);
    if (!s.caseB || !s.institutionId) throw errors.conflict("NOT_LINKABLE", "This suggestion has no disposed case.");
    const at = await now();
    await reopenInTx(tx, user, s.caseB.id, reason);
    const result = await linkIntoGroup(tx, user, {
      institutionId: s.institutionId,
      caseIds: [s.caseA.id, s.caseB.id],
      at,
      suggestionId: id,
      remarks: `Closure reviewed: reopened ${s.caseB.caseNo} and linked it with ${s.caseA.caseNo}.`,
    });
    await closeSuggestion(tx, user, id, "LINKED", at);
    return result;
  }, TX_OPTIONS);
}
