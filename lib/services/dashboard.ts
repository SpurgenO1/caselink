import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { OFFICER_ROLES, regionScope, type CurrentUser } from "@/lib/auth";
import { daysBetween, now, toDateOnly } from "@/lib/clock";
import { myAlertsWhere } from "@/lib/services/alerts";
import { getSetting } from "@/lib/services/settings";
import { statusBucket, type StatusBucket } from "@/lib/schemas";

// Dashboard numbers. Regional officers see their region; everyone else sees every bureau.

function scope(user: CurrentUser): Prisma.CaseWhereInput {
  const region = regionScope(user);
  return region ? { institution: { regionId: region } } : {};
}

const OPEN: Prisma.CaseWhereInput = { status: { not: "DISPOSED" } };

export async function getSummary(user: CurrentUser) {
  const today = toDateOnly(await now());
  const where = scope(user);
  const [byStatus, beyond, topInstitutions, attention, highlight] = await Promise.all([
    prisma.case.groupBy({ by: ["status"], where, _count: true }),
    prisma.case.count({ where: { ...where, ...OPEN, slaDueOn: { lt: today } } }),
    prisma.case.groupBy({
      by: ["institutionId"],
      where: { ...where, ...OPEN, institutionId: { not: null } },
      _count: true,
      orderBy: { _count: { institutionId: "desc" } },
      take: 5,
    }),
    needsAttention(user),
    highlightedOverlap(user),
  ]);

  const kpi: Record<StatusBucket, number> = { pending: 0, underProcess: 0, transferred: 0, disposed: 0 };
  let total = 0;
  for (const row of byStatus) {
    kpi[statusBucket[row.status]] += row._count;
    total += row._count;
  }

  const names = await prisma.institution.findMany({
    where: { id: { in: topInstitutions.map((t) => t.institutionId!) } },
    select: { id: true, name: true, district: true },
  });
  return {
    kpis: { total, ...kpi, beyondTimeline: beyond },
    topInstitutions: topInstitutions.map((t) => ({ ...names.find((n) => n.id === t.institutionId)!, open: t._count })),
    attention,
    highlight,
  };
}

/** What needs this user: decisions waiting for their bureau, held actions they lead, deadline alerts. */
async function needsAttention(user: CurrentUser) {
  const detection = await getSetting("detection");
  const bureauId = user.bureau?.id;
  const isSenior = user.role === "SENIOR_MANAGEMENT";
  const isOfficer = OFFICER_ROLES.includes(user.role);

  const suggestionWhere: Prisma.SuggestionWhereInput = isSenior
    ? { status: "PENDING" }
    : isOfficer && bureauId
      ? {
          status: "PENDING",
          OR: [
            { type: { in: ["OVERLAP", "DUPLICATE"] }, OR: [{ caseA: { bureauId } }, { caseB: { bureauId } }] },
            { type: "FALSE_CLOSURE", caseB: { bureauId } },
            ...(user.bureau?.code === detection.regulatoryBureau ? [{ type: "BRIDGE" as const }] : []),
          ],
        }
      : { id: "00000000-0000-0000-0000-000000000000" };

  const [decisions, acks, deadline] = await Promise.all([
    prisma.suggestion.count({ where: suggestionWhere }),
    prisma.ackRequest.count({
      where: { status: "PENDING", ...(isSenior ? {} : { group: { leadBureauId: bureauId ?? "00000000-0000-0000-0000-000000000000" } }) },
    }),
    prisma.alert.count({ where: { ...myAlertsWhere(user), type: { in: ["SLA_BREACH", "ESCALATION", "ORPHAN", "PING_PONG"] } } }),
  ]);
  return { decisions, acks, deadline };
}

/** The most confident open overlap, shown as a card on the dashboard. */
async function highlightedOverlap(user: CurrentUser) {
  const region = regionScope(user);
  const s = await prisma.suggestion.findFirst({
    where: { status: "PENDING", type: "OVERLAP", ...(region ? { institution: { regionId: region } } : {}) },
    orderBy: [{ confidence: "desc" }, { createdAt: "desc" }],
    include: {
      institution: { select: { id: true, name: true } },
      caseA: { select: { id: true, caseNo: true, bureau: { select: { name: true } } } },
      caseB: { select: { id: true, caseNo: true, bureau: { select: { name: true } } } },
    },
  });
  return s;
}

const AGE_BUCKETS = [
  { label: "0–15 days", max: 15 },
  { label: "16–30 days", max: 30 },
  { label: "31–60 days", max: 60 },
  { label: "Over 60 days", max: Infinity },
] as const;

/** Open cases by age, per bureau. */
export async function getAgeing(user: CurrentUser) {
  const today = toDateOnly(await now());
  const cases = await prisma.case.findMany({
    where: { ...scope(user), ...OPEN },
    select: { receivedOn: true, bureau: { select: { code: true, name: true } } },
  });
  const buckets = AGE_BUCKETS.map((b) => ({ label: b.label, total: 0, byBureau: {} as Record<string, number> }));
  for (const c of cases) {
    const age = daysBetween(c.receivedOn, today);
    const b = buckets[AGE_BUCKETS.findIndex((x) => age <= x.max)];
    b.total++;
    b.byBureau[c.bureau.code] = (b.byBureau[c.bureau.code] ?? 0) + 1;
  }
  return { buckets, open: cases.length };
}

/** Open cases per bureau, split by what stage they are at. */
export async function getWorkload(user: CurrentUser) {
  const today = toDateOnly(await now());
  const [bureaus, rows, beyond] = await Promise.all([
    prisma.bureau.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.case.groupBy({ by: ["bureauId", "status"], where: { ...scope(user), ...OPEN }, _count: true }),
    prisma.case.groupBy({ by: ["bureauId"], where: { ...scope(user), ...OPEN, slaDueOn: { lt: today } }, _count: true }),
  ]);
  return bureaus.map((b) => {
    const mine = rows.filter((r) => r.bureauId === b.id);
    const sum = (bucket: StatusBucket) => mine.filter((r) => statusBucket[r.status] === bucket).reduce((n, r) => n + r._count, 0);
    return {
      ...b,
      pending: sum("pending"),
      underProcess: sum("underProcess"),
      transferred: sum("transferred"),
      beyondSla: beyond.find((x) => x.bureauId === b.id)?._count ?? 0,
    };
  });
}
