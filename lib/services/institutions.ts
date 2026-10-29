import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import { now, toDateOnly } from "@/lib/clock";
import { matchInstitution } from "@/lib/engines/matching/match";
import { computeResponsiveness } from "@/lib/engines/coordination/responsiveness";
import { getSetting } from "@/lib/services/settings";
import { regionScope, type CurrentUser } from "@/lib/auth";

/** Fuzzy "Did you mean…" candidates with confidence and reasons. */
export async function matchForUser(user: CurrentUser, q: { name: string; pincode?: string; district?: string }) {
  return matchInstitution({ ...q, regionId: regionScope(user) }, await getSetting("matching"));
}

// ---------- Institution 360 ----------

const PAGE_SIZE = 25;

export async function listInstitutions(user: CurrentUser, q: { q?: string; page: number }) {
  const region = regionScope(user);
  const text = q.q ? { contains: q.q, mode: "insensitive" as const } : undefined;
  const where: Prisma.InstitutionWhereInput = {
    ...(region ? { regionId: region } : {}),
    ...(text ? { OR: [{ name: text }, { permanentId: text }, { district: text }, { aliases: { some: { alias: text } } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.institution.count({ where }),
    prisma.institution.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (q.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, name: true, permanentId: true, district: true, state: true,
        region: { select: { code: true, name: true } },
        trust: { select: { name: true } },
        _count: { select: { cases: true } },
      },
    }),
  ]);
  const [open, responsiveness] = await Promise.all([
    prisma.case.groupBy({
      by: ["institutionId"],
      where: { institutionId: { in: rows.map((r) => r.id) }, status: { not: "DISPOSED" } },
      _count: true,
    }),
    responsivenessFor(rows.map((r) => r.id)),
  ]);
  return {
    total,
    page: q.page,
    pageSize: PAGE_SIZE,
    rows: rows.map((r) => ({
      ...r,
      totalCases: r._count.cases,
      openCases: open.find((o) => o.institutionId === r.id)?._count ?? 0,
      responsiveness: responsiveness.get(r.id)!,
    })),
  };
}

async function loadVisible(user: CurrentUser, id: string) {
  assertId(id, "Institution");
  const region = regionScope(user);
  const inst = await prisma.institution.findFirst({
    where: { id, ...(region ? { regionId: region } : {}) },
    include: {
      region: { select: { code: true, name: true } },
      trust: { select: { id: true, name: true, institutions: { select: { id: true, name: true } } } },
      aliases: { orderBy: { createdAt: "asc" }, select: { id: true, alias: true, createdAt: true, confirmedBy: { select: { name: true } } } },
    },
  });
  if (!inst) throw errors.notFound("Institution");
  return inst;
}

export async function getInstitution(user: CurrentUser, id: string) {
  const inst = await loadVisible(user, id);
  const today = toDateOnly(await now());
  const cases = await prisma.case.findMany({
    where: { institutionId: id },
    orderBy: { receivedOn: "desc" },
    select: {
      id: true, caseNo: true, status: true, subject: true, category: true, receivedOn: true, disposedOn: true,
      slaDueOn: true, flags: true, groupId: true, rawInstitutionName: true,
      bureau: { select: { id: true, code: true, name: true } },
      assignedTo: { select: { name: true } },
    },
  });
  const bureaus = await prisma.bureau.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } });
  const groups = await prisma.caseGroup.findMany({
    where: { institutionId: id, status: "OPEN" },
    select: { id: true, leadBureau: { select: { name: true } }, _count: { select: { cases: true } } },
  });
  return {
    ...inst,
    trust: inst.trust ? { ...inst.trust, institutions: inst.trust.institutions.filter((i) => i.id !== id) } : null,
    bureaus,
    perBureau: bureaus.map((b) => ({
      ...b,
      open: cases.filter((c) => c.bureau.id === b.id && c.status !== "DISPOSED").length,
      total: cases.filter((c) => c.bureau.id === b.id).length,
    })),
    cases: cases.map((c) => ({
      ...c,
      beyondSla: c.status !== "DISPOSED" && Boolean(c.slaDueOn && c.slaDueOn < today),
    })),
    groups,
    firstCaseOn: cases.at(-1)?.receivedOn ?? null,
    responsiveness: (await responsivenessFor([id])).get(id)!,
    trustNetwork: inst.trust ? await trustNetwork(inst.trust.id, id) : null,
  };
}

/** Kinds of event worth showing on the institution's timeline (alert bookkeeping is left out). */
const TIMELINE_TYPES = [
  "CREATED", "ASSIGNED", "STARTED", "NOTICE_SENT", "REPLY_RECEIVED", "REMARK", "TRANSFERRED", "TRANSFER_ACCEPTED",
  "DISPOSED", "REOPENED", "DOCUMENT_UPLOADED", "STATUS_CHANGED", "LINKED", "NOT_RELATED", "ACK_REQUESTED",
  "ACK_APPROVED", "ACK_OVERRIDDEN", "ACK_REJECTED", "CLOSURE_DOUBTFUL", "BRIDGE_SUGGESTED", "SUGGESTIONS_RAISED",
];

export async function getInstitutionTimeline(user: CurrentUser, id: string) {
  await loadVisible(user, id);
  return prisma.caseEvent.findMany({
    where: { institutionId: id, caseId: { not: null }, type: { in: TIMELINE_TYPES } },
    orderBy: { seq: "desc" },
    take: 300,
    select: {
      id: true, type: true, at: true, remarks: true, fromStatus: true, toStatus: true,
      case: { select: { id: true, caseNo: true } },
      bureau: { select: { code: true, name: true } },
      actor: { select: { name: true } },
    },
  });
}

/** End of the given day in India time, as an instant. */
function endOfDayIST(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1) - 5.5 * 3600_000 - 1);
}

/**
 * Timeline Replay: which cases were open, in which bureau and in what status at the end of a past
 * day, rebuilt from case_events and transfers (nothing is stored per day).
 */
export async function replayInstitution(user: CurrentUser, id: string, isoDate: string) {
  await loadVisible(user, id);
  const until = endOfDayIST(isoDate);
  const cases = await prisma.case.findMany({
    where: { institutionId: id, receivedOn: { lte: new Date(isoDate) } },
    orderBy: { receivedOn: "asc" },
    select: {
      id: true, caseNo: true, subject: true, receivedOn: true, bureauId: true,
      events: { where: { at: { lte: until } }, orderBy: { seq: "asc" }, select: { type: true, toStatus: true } },
      transfers: { orderBy: { sentAt: "asc" }, select: { fromBureauId: true, toBureauId: true, sentAt: true } },
    },
  });
  const bureaus = await prisma.bureau.findMany({ select: { id: true, code: true, name: true } });
  const byId = new Map(bureaus.map((b) => [b.id, b]));

  const rows = cases
    .filter((c) => c.events.length > 0)
    .map((c) => {
      const status = [...c.events].reverse().find((e) => e.toStatus)?.toStatus ?? "RECEIVED";
      const sent = c.transfers.filter((t) => t.sentAt <= until);
      const holder = sent.length ? sent.at(-1)!.toBureauId : (c.transfers[0]?.fromBureauId ?? c.bureauId);
      return {
        id: c.id,
        caseNo: c.caseNo,
        subject: c.subject,
        receivedOn: c.receivedOn,
        status,
        open: status !== "DISPOSED",
        linked: c.events.some((e) => e.type === "LINKED"),
        bureau: byId.get(holder)!,
      };
    });

  return {
    date: isoDate,
    cases: rows,
    perBureau: bureaus
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((b) => ({ ...b, open: rows.filter((r) => r.open && r.bureau.id === b.id).length, disposed: rows.filter((r) => !r.open && r.bureau.id === b.id).length })),
  };
}

// ---------- responsiveness index ----------

const NOTICE_EVENTS: Prisma.CaseEventWhereInput = {
  OR: [
    { type: { in: ["NOTICE_SENT", "REPLY_RECEIVED"] } },
    { type: "STATUS_CHANGED", OR: [{ toStatus: "AWAITING_REPLY" }, { fromStatus: "AWAITING_REPLY" }] },
    { type: "REMARK", fromStatus: "AWAITING_REPLY" },
  ],
};

/** Responsiveness for several institutions at once (one query). */
export async function responsivenessFor(institutionIds: string[]) {
  const [events, detection, at] = await Promise.all([
    prisma.caseEvent.findMany({
      where: { institutionId: { in: institutionIds }, caseId: { not: null }, ...NOTICE_EVENTS },
      select: { institutionId: true, caseId: true, type: true, fromStatus: true, toStatus: true, at: true },
    }),
    getSetting("detection"),
    now(),
  ]);
  return new Map(
    institutionIds.map((id) => [
      id,
      computeResponsiveness(
        events.filter((e) => e.institutionId === id).map((e) => ({ ...e, caseId: e.caseId! })),
        at,
        detection.replyDueDays,
      ),
    ]),
  );
}

// ---------- trust network ----------

/**
 * Institutions run by the same trust, their open cases by issue, and the issues open at two or
 * more of them: a sign the problem may sit with the trust, not one college.
 */
async function trustNetwork(trustId: string, currentId: string) {
  const trust = await prisma.trust.findUniqueOrThrow({
    where: { id: trustId },
    select: {
      name: true,
      institutions: {
        orderBy: { name: "asc" },
        select: {
          id: true, name: true, district: true,
          cases: { where: { status: { not: "DISPOSED" } }, select: { fingerprint: { select: { issueType: true } } } },
        },
      },
    },
  });
  const institutions = trust.institutions.map((i) => {
    const issues: Record<string, number> = {};
    for (const c of i.cases) {
      const issue = c.fingerprint?.issueType ?? "other";
      issues[issue] = (issues[issue] ?? 0) + 1;
    }
    return { id: i.id, name: i.name, district: i.district, current: i.id === currentId, open: i.cases.length, issues };
  });
  const allIssues = [...new Set(institutions.flatMap((i) => Object.keys(i.issues)))].filter((x) => x !== "other");
  const patterns = allIssues
    .map((issue) => ({ issue, institutions: institutions.filter((i) => i.issues[issue]).map((i) => i.name) }))
    .filter((p) => p.institutions.length >= 2)
    .sort((a, b) => b.institutions.length - a.institutions.length);
  return { name: trust.name, institutions, patterns, openTotal: institutions.reduce((n, i) => n + i.open, 0) };
}
