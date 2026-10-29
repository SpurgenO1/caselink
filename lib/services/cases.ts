import type { CaseStatus, Prisma } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import { canWorkOnCase, CASE_WORKER_ROLES, OFFICER_ROLES, regionScope, userById, type CurrentUser } from "@/lib/auth";
import { addDays, daysBetween, now, toDateOnly } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { slaDueDate } from "@/lib/engines/sla/due";
import { computeNextAction } from "@/lib/engines/sla/next-action";
import { computePriority } from "@/lib/engines/sla/priority";
import { isoDateIST } from "@/lib/utils";
import { extractFingerprint } from "@/lib/engines/matching/fingerprint";
import { matchInstitution } from "@/lib/engines/matching/match";
import { findRelations, type Relation } from "@/lib/engines/matching/relations";
import { findDoubtfulClosures, type DoubtfulClosure } from "@/lib/engines/coordination/false-closure";
import { raiseAlerts, resolveAlerts } from "@/lib/services/alerts";
import { checkGenuineness } from "@/lib/engines/matching/genuineness";
import { scanBridge } from "@/lib/services/bridge";
import { syncContradictions, syncGroupFlags } from "@/lib/services/groups";
import { getSetting } from "@/lib/services/settings";
import {
  actionLabel,
  caseActions,
  caseStatuses,
  finalActions,
  statusBucket,
  nextStatus,
  statusLabel,
  type CaseAction,
  type CaseListQuery,
  type ConflictAck,
  type CasePreviewInput,
  type CreateCaseInput,
  type FingerprintInput,
  type OutcomeType,
  type RecordActionInput,
} from "@/lib/schemas";

// The case service. The only code that changes cases.status (rule 9). Every write and its
// case_events row happen in one transaction (rule 5).

const TX_OPTIONS = { timeout: 15_000 };

// ---------- reads ----------

const listInclude = {
  institution: { select: { id: true, name: true, permanentId: true, region: { select: { code: true } } } },
  bureau: { select: { id: true, code: true, name: true } },
  assignedTo: { select: { id: true, name: true } },
  transfers: {
    where: { acceptedAt: null },
    orderBy: { sentAt: "desc" },
    take: 1,
    include: { toBureau: { select: { name: true } } },
  },
  ackRequests: { where: { status: "PENDING" }, take: 1, select: { id: true, action: true, createdAt: true } },
  group: { select: { leadBureau: { select: { name: true } } } },
  fingerprint: { select: { issueType: true } },
} satisfies Prisma.CaseInclude;

/** Settings and today's date for priority, read once per request. */
async function priorityContext() {
  const [cfg, fp, at] = await Promise.all([getSetting("priority"), getSetting("fingerprint"), now()]);
  return { cfg, urgent: fp.urgentIssues, today: toDateOnly(at), monthDay: isoDateIST(at).slice(5) };
}
type PriorityContext = Awaited<ReturnType<typeof priorityContext>>;

function priorityFor(c: { status: CaseStatus; flags: string[]; slaDueOn: Date | null; fingerprint: { issueType: string } | null }, p: PriorityContext) {
  return computePriority({ ...c, issueType: c.fingerprint?.issueType ?? null }, p.today, p.monthDay, p.cfg, p.urgent);
}

function visibleWhere(user: CurrentUser): Prisma.CaseWhereInput {
  const region = regionScope(user);
  return region ? { institution: { regionId: region } } : {};
}

export async function listCases(user: CurrentUser, q: CaseListQuery) {
  const today = toDateOnly(await now());
  const and: Prisma.CaseWhereInput[] = [visibleWhere(user)];

  if (q.q) {
    const text = { contains: q.q, mode: "insensitive" as const };
    and.push({
      OR: [
        { caseNo: text },
        { rawInstitutionName: text },
        { subject: text },
        { institution: { name: text } },
        { institution: { permanentId: text } },
      ],
    });
  }
  if (q.bureau) and.push({ bureauId: q.bureau });
  if (q.region) and.push({ institution: { regionId: q.region } });
  if (q.category) and.push({ category: q.category });
  if (q.status) and.push({ status: q.status });
  if (q.bucket) and.push({ status: { in: caseStatuses.filter((st) => statusBucket[st] === q.bucket) } });
  if (q.from) and.push({ receivedOn: { gte: new Date(q.from) } });
  if (q.to) and.push({ receivedOn: { lte: new Date(q.to) } });
  if (q.view === "my-bureau" && user.bureau) and.push({ bureauId: user.bureau.id });
  if (q.view === "beyond-sla") and.push({ status: { not: "DISPOSED" }, slaDueOn: { lt: today } });
  if (q.view === "linked") and.push({ groupId: { not: null } });

  const where: Prisma.CaseWhereInput = { AND: and };
  const pctx = await priorityContext();
  const byPriority = q.sort === "priority";
  const [total, fetched, detection] = await Promise.all([
    prisma.case.count({ where }),
    prisma.case.findMany({
      where,
      include: listInclude,
      orderBy: [{ receivedOn: "desc" }, { caseNo: "desc" }],
      // Priority is computed, not stored, so that sort pages in memory (fine at prototype scale).
      skip: byPriority ? 0 : (q.page - 1) * q.pageSize,
      take: byPriority ? 2000 : q.pageSize,
    }),
    getSetting("detection"),
  ]);
  const rows = byPriority
    ? fetched
        .map((c) => ({ c, score: priorityFor({ ...c, flags: withComputedFlags(c, today) }, pctx)?.score ?? -1 }))
        .sort((a, b) => b.score - a.score)
        .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
        .map((x) => x.c)
    : fetched;

  return {
    total,
    page: q.page,
    pageSize: q.pageSize,
    rows: rows.map((c) => ({
      id: c.id,
      caseNo: c.caseNo,
      institution: c.institution,
      rawInstitutionName: c.rawInstitutionName,
      bureau: c.bureau,
      category: c.category,
      subject: c.subject,
      status: c.status,
      flags: withComputedFlags(c, today),
      officer: c.assignedTo,
      receivedOn: c.receivedOn,
      ageDays: daysBetween(c.receivedOn, c.disposedOn ?? today),
      nextAction: nextActionFor(c, today, detection),
      priority: priorityFor({ ...c, flags: withComputedFlags(c, today) }, pctx),
    })),
  };
}

type ListRow = Prisma.CaseGetPayload<{ include: typeof listInclude }>;

/** BEYOND_SLA is shown as soon as the date passes, even before the SLA check runs. */
function withComputedFlags(c: { status: CaseStatus; flags: string[]; slaDueOn: Date | null }, today: Date) {
  const flags = new Set(c.flags);
  if (c.status !== "DISPOSED" && c.slaDueOn && c.slaDueOn < today) flags.add("BEYOND_SLA");
  if (c.status === "DISPOSED") flags.delete("BEYOND_SLA");
  return [...flags];
}

function nextActionFor(c: ListRow, at: Date, detection: Awaited<ReturnType<typeof getSetting<"detection">>>) {
  const pending = c.transfers[0];
  return computeNextAction(
    {
      status: c.status,
      flags: c.flags,
      slaDueOn: c.slaDueOn,
      lastActionAt: c.lastActionAt,
      bureauName: c.bureau.name,
      assigneeName: c.assignedTo?.name ?? null,
      pendingTransfer: pending ? { sentAt: pending.sentAt, toBureauName: pending.toBureau.name } : null,
      pendingAck: c.ackRequests.length ? { leadBureauName: c.group?.leadBureau?.name ?? "Lead bureau" } : null,
    },
    at,
    detection,
  );
}

export async function getCase(user: CurrentUser, id: string) {
  assertId(id, "Case");
  const c = await prisma.case.findFirst({
    where: { id, ...visibleWhere(user) },
    include: {
      ...listInclude,
      institution: {
        select: {
          id: true, name: true, permanentId: true, district: true, state: true, pincode: true,
          regionId: true, region: { select: { code: true, name: true } },
        },
      },
      fingerprint: true,
      documents: { orderBy: { createdAt: "desc" }, include: { uploadedBy: { select: { name: true } } } },
      group: {
        include: {
          leadBureau: { select: { id: true, code: true, name: true } },
          cases: {
            where: { id: { not: id } },
            select: { id: true, caseNo: true, status: true, bureau: { select: { code: true, name: true } } },
          },
        },
      },
    },
  });
  if (!c) throw errors.notFound("Case");

  const [allTransfers, detection, suggestions] = await Promise.all([
    prisma.transfer.findMany({
      where: { caseId: id },
      orderBy: { sentAt: "asc" },
      include: {
        fromBureau: { select: { code: true, name: true } },
        toBureau: { select: { code: true, name: true } },
        acceptedBy: { select: { name: true } },
      },
    }),
    getSetting("detection"),
    prisma.suggestion.findMany({
      where: { status: "PENDING", OR: [{ caseAId: id }, { caseBId: id }] },
      select: {
        id: true, type: true, confidence: true,
        caseA: { select: { id: true, caseNo: true, bureau: { select: { name: true } } } },
        caseB: { select: { id: true, caseNo: true, bureau: { select: { name: true } } } },
      },
    }),
  ]);
  const today = toDateOnly(await now());
  const kase = { bureauId: c.bureauId, regionId: c.institution?.regionId ?? null };

  return {
    ...c,
    transfers: allTransfers,
    pendingSuggestions: suggestions.map((sg) => ({
      id: sg.id,
      type: sg.type,
      confidence: sg.confidence,
      other: sg.caseA.id === id ? sg.caseB : sg.caseA,
    })),
    flags: withComputedFlags(c, today),
    ageDays: daysBetween(c.receivedOn, c.disposedOn ?? today),
    nextAction: nextActionFor(c, today, detection),
    pendingAck: c.ackRequests[0] ?? null,
    priority: priorityFor({ ...c, flags: withComputedFlags(c, today) }, await priorityContext()),
    // While a final action waits for the lead bureau, no other final action can be started.
    allowedActions: caseActions.filter(
      (a) => nextStatus(a, c.status) && mayDo(user, a, kase) && !(c.ackRequests.length && finalActions.includes(a)),
    ),
  };
}

export async function getCaseEvents(user: CurrentUser, id: string) {
  assertId(id, "Case");
  const c = await prisma.case.findFirst({ where: { id, ...visibleWhere(user) }, select: { id: true } });
  if (!c) throw errors.notFound("Case");
  return prisma.caseEvent.findMany({
    where: { caseId: id },
    orderBy: { seq: "asc" },
    include: { actor: { select: { name: true } }, bureau: { select: { code: true, name: true } } },
  });
}

// ---------- permissions ----------

type CaseScope = { bureauId: string; regionId: string | null };

function mayDo(user: CurrentUser, action: CaseAction, kase: CaseScope): boolean {
  if (action === "TRANSFER" && user.role === "SENIOR_MANAGEMENT") return true;
  return canWorkOnCase(user, kase);
}

// ---------- writes ----------

type Locked = Prisma.CaseGetPayload<{ include: { institution: { select: { regionId: true } } } }>;

async function lockCase(tx: Tx, id: string): Promise<Locked> {
  assertId(id, "Case");
  await tx.$queryRaw`select id from cases where id = ${id}::uuid for update`;
  const c = await tx.case.findUnique({ where: { id }, include: { institution: { select: { regionId: true } } } });
  if (!c) throw errors.notFound("Case");
  return c;
}

type Change = {
  remarks: string;
  eventType: string;
  payload?: Record<string, unknown>;
  data?: Prisma.CaseUncheckedUpdateInput;
  /** Bureau recorded on the event; defaults to the case's bureau before the change. */
  eventBureauId?: string;
};

/** Permission and lifecycle check; returns the status the action leads to. */
function assertAllowed(user: CurrentUser, c: Locked, action: CaseAction): CaseStatus {
  if (!mayDo(user, action, { bureauId: c.bureauId, regionId: c.institution?.regionId ?? null })) {
    throw errors.forbidden("Only the bureau handling this case can do this.");
  }
  const to = nextStatus(action, c.status);
  if (!to) {
    throw errors.conflict(
      "INVALID_TRANSITION",
      `“${actionLabel[action]}” is not possible while the case is ${statusLabel[c.status].toLowerCase()}.`,
    );
  }
  return to;
}

/** Checks permission and the lifecycle, then updates the case and logs the event. */
async function transition(tx: Tx, user: CurrentUser, c: Locked, action: CaseAction, change: Change) {
  const to = assertAllowed(user, c, action);
  const at = await now();
  const updated = await tx.case.update({
    where: { id: c.id },
    data: { ...change.data, status: to, lastActionAt: at, lastActionText: change.remarks },
  });
  await logEvent(tx, {
    type: change.eventType,
    caseId: c.id,
    institutionId: c.institutionId,
    actorId: user.id,
    bureauId: change.eventBureauId ?? user.bureau?.id ?? c.bureauId,
    fromStatus: c.status,
    toStatus: to,
    remarks: change.remarks,
    payload: change.payload,
    at,
  });
  return updated;
}

// ---------- registration, with matching ----------

type MatchFacts = {
  rawInstitutionName: string;
  institutionId?: string;
  description?: string;
  category?: string;
  pincode?: string;
  district?: string;
  fingerprint?: FingerprintInput;
};

/** Fingerprint, institution candidates and the picked institution's evidence, shared by preview and save. */
async function analyse(user: CurrentUser, f: MatchFacts, at: Date) {
  const [matching, fpCfg] = await Promise.all([getSetting("matching"), getSetting("fingerprint")]);
  const extracted = extractFingerprint(`${f.rawInstitutionName}\n${f.description ?? ""}`, fpCfg, {
    category: f.category,
    maxYear: at.getUTCFullYear(),
  });
  const fingerprint = f.fingerprint ?? extracted;
  const candidates = await matchInstitution(
    { name: f.rawInstitutionName, pincode: f.pincode, district: f.district, text: f.description, regionId: regionScope(user) },
    matching,
  );
  const picked = f.institutionId ? candidates.find((c) => c.institution.id === f.institutionId) : undefined;
  const institutionMatch = f.institutionId
    ? { method: "officer_confirmed", confidence: picked?.confidence ?? null, level: picked?.level ?? null, reasons: picked?.reasons ?? [] }
    : null;
  return { fingerprint, extracted, candidates, institutionMatch, matching };
}

export async function previewCase(user: CurrentUser, input: CasePreviewInput) {
  const at = await now();
  const { fingerprint, extracted, candidates, matching } = await analyse(user, input, at);
  const bureauId = OFFICER_ROLES.includes(user.role) ? user.bureau?.id : input.bureauId;
  const relations =
    input.institutionId && bureauId
      ? await findRelations(
          prisma,
          {
            institutionId: input.institutionId,
            bureauId,
            receivedOn: input.receivedOn ? new Date(input.receivedOn) : toDateOnly(at),
            rawInstitutionName: input.rawInstitutionName,
            fingerprint,
          },
          await getSetting("detection"),
          matching,
        )
      : [];
  const genuineness = input.description
    ? await genuinenessReasons(prisma, {
        description: input.description,
        fingerprint,
        institutionMatched: Boolean(input.institutionId),
        receivedOn: input.receivedOn ? new Date(input.receivedOn) : toDateOnly(at),
      })
    : [];
  return { fingerprint: extracted, candidates, relations, genuineness };
}

/** Reasons to verify a complaint before acting on it (empty = nothing to check). */
async function genuinenessReasons(
  db: Tx,
  c: { id?: string; description: string; fingerprint: FingerprintInput; institutionMatched: boolean; receivedOn: Date },
) {
  const cfg = await getSetting("genuineness", db);
  const recent = await db.case.findMany({
    where: {
      ...(c.id ? { id: { not: c.id } } : {}),
      receivedOn: { gte: addDays(c.receivedOn, -cfg.copyPasteWindowDays), lte: addDays(c.receivedOn, 1) },
    },
    select: { caseNo: true, description: true },
    take: 500,
  });
  return checkGenuineness(c, recent, cfg);
}

export async function createCase(user: CurrentUser, input: CreateCaseInput) {
  if (!CASE_WORKER_ROLES.includes(user.role) && user.role !== "SENIOR_MANAGEMENT") {
    throw errors.forbidden("Your role cannot register cases.");
  }
  const bureauId = OFFICER_ROLES.includes(user.role) ? user.bureau?.id : input.bureauId;
  if (!bureauId) throw errors.badRequest("Choose the bureau that will handle this case.", { bureauId: "Choose a bureau" });

  const at = await now();
  const receivedOn = new Date(input.receivedOn);
  // One day of slack: India is ahead of UTC, so "today" in IST can be tomorrow in UTC.
  if (receivedOn > addDays(toDateOnly(at), 1)) {
    throw errors.badRequest("Received date cannot be in the future.", { receivedOn: "Cannot be in the future" });
  }

  const { fingerprint, institutionMatch, matching } = await analyse(user, input, at);
  const detection = await getSetting("detection");

  return prisma.$transaction(async (tx) => {
    const bureau = await tx.bureau.findUnique({ where: { id: bureauId } });
    if (!bureau) throw errors.badRequest("Unknown bureau.", { bureauId: "Unknown bureau" });

    if (input.institutionId) {
      const inst = await tx.institution.findUnique({ where: { id: input.institutionId }, select: { regionId: true } });
      if (!inst) throw errors.badRequest("Unknown institution.", { institutionId: "Unknown institution" });
      const region = regionScope(user);
      if (region && inst.regionId !== region) throw errors.forbidden("This institution is outside your region.");
    }

    const created = await insertCase(tx, user, bureau, {
      institutionId: input.institutionId ?? null,
      rawInstitutionName: input.rawInstitutionName,
      receivedOn,
      source: input.source,
      category: input.category,
      subject: input.subject,
      description: input.description,
      institutionMatch,
    }, fingerprint, at, Boolean(input.fingerprint));

    // Genuineness: flag for verification with reasons; never reject.
    const doubts = await genuinenessReasons(tx, {
      id: created.id,
      description: input.description,
      fingerprint,
      institutionMatched: Boolean(created.institutionId),
      receivedOn: created.receivedOn,
    });
    if (doubts.length) {
      await tx.case.update({
        where: { id: created.id },
        data: { flags: ["CHECK_GENUINE"], verification: { status: "NEEDS_CHECK", reasons: doubts } },
      });
      await raiseAlerts(tx, [
        {
          type: "GENUINENESS",
          level: "INFO",
          dedupeKey: `genuine:${created.id}`,
          caseId: created.id,
          bureauId: bureau.id,
          message: `${created.caseNo} needs verification: ${doubts[0]}${doubts.length > 1 ? ` (+${doubts.length - 1} more)` : ""}.`,
        },
      ]);
      await logEvent(tx, {
        type: "GENUINENESS_FLAGGED",
        caseId: created.id,
        institutionId: created.institutionId,
        bureauId: bureau.id,
        remarks: `Needs verification: ${doubts.join("; ")}.`,
        payload: { reasons: doubts },
        at,
      });
    }

    // A re-complaint soon after a disposal makes that closure doubtful; it is not also a duplicate.
    const doubtful = created.institutionId
      ? await findDoubtfulClosures(
          tx,
          { id: created.id, institutionId: created.institutionId, issueType: fingerprint.issueType, receivedOn: created.receivedOn },
          detection,
          at,
        )
      : [];
    if (doubtful.length) await raiseDoubtfulClosures(tx, created, doubtful, at);

    const relations = created.institutionId
      ? await findRelations(
          tx,
          {
            id: created.id,
            institutionId: created.institutionId,
            bureauId,
            receivedOn: created.receivedOn,
            rawInstitutionName: created.rawInstitutionName,
            fingerprint,
            excludeIds: doubtful.map((d) => d.id),
          },
          detection,
          matching,
        )
      : [];
    if (relations.length) await raiseSuggestions(tx, created, bureau, relations, at);

    // Grievance-to-Regulation Bridge: does this complaint complete a cluster?
    const bridged =
      created.institutionId && bureau.code === detection.bridgeSourceBureau
        ? await scanBridge(tx, detection, at, { institutionId: created.institutionId, issueType: fingerprint.issueType })
        : 0;

    return { ...created, suggestions: relations.length + doubtful.length + bridged };
  }, TX_OPTIONS);
}

type NewCase = {
  institutionId: string | null;
  rawInstitutionName: string;
  receivedOn: Date;
  source: string;
  category: string;
  subject: string;
  description: string;
  institutionMatch: Record<string, unknown> | null;
};

/** Numbers, dates and inserts a case with its fingerprint and CREATED event. Status is RECEIVED. */
export async function insertCase(
  tx: Tx,
  user: CurrentUser,
  bureau: { id: string; code: string },
  data: NewCase,
  fingerprint: FingerprintInput,
  at: Date,
  fingerprintEdited: boolean,
) {
  // Case numbers run per bureau per year: PGRC/2026/0042.
  const prefix = `${bureau.code}/${at.getUTCFullYear()}/`;
  await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${prefix}))`;
  const last = await tx.case.findFirst({ where: { caseNo: { startsWith: prefix } }, orderBy: { caseNo: "desc" } });
  const n = last ? Number(last.caseNo.slice(prefix.length)) + 1 : 1;
  const caseNo = `${prefix}${String(n).padStart(4, "0")}`;
  const slaDue = await slaDueDate(tx, bureau.id, data.category, data.receivedOn);

  const created = await tx.case.create({
    data: {
      caseNo,
      institutionId: data.institutionId,
      rawInstitutionName: data.rawInstitutionName,
      receivedOn: toDateOnly(data.receivedOn),
      source: data.source,
      category: data.category,
      subject: data.subject,
      description: data.description,
      bureauId: bureau.id,
      status: "RECEIVED",
      lastActionAt: at,
      lastActionText: "Case registered.",
      slaDueOn: slaDue,
      expectedDisposalOn: slaDue,
      institutionMatch: (data.institutionMatch ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
  await tx.caseFingerprint.create({
    data: {
      caseId: created.id,
      issueType: fingerprint.issueType,
      year: fingerprint.year,
      course: fingerprint.course,
      amount: fingerprint.amount,
      remedy: fingerprint.remedy,
      editedById: fingerprintEdited ? user.id : null,
    },
  });
  await logEvent(tx, {
    type: "CREATED",
    caseId: created.id,
    institutionId: created.institutionId,
    actorId: user.id,
    bureauId: bureau.id,
    toStatus: "RECEIVED",
    remarks: "Case registered.",
    payload: { caseNo, source: data.source, rawInstitutionName: data.rawInstitutionName, institutionMatch: data.institutionMatch },
    at,
  });
  return created;
}

/** Marks each closure doubtful, asks its bureau to review it, and logs it on both cases. */
async function raiseDoubtfulClosures(
  tx: Tx,
  created: { id: string; caseNo: string; institutionId: string | null },
  doubtful: DoubtfulClosure[],
  at: Date,
) {
  for (const d of doubtful) {
    const s = await tx.suggestion.create({
      data: {
        type: "FALSE_CLOSURE",
        caseAId: created.id,
        caseBId: d.id,
        institutionId: created.institutionId,
        confidence: d.confidence,
        reasons: d.reasons,
      },
    });
    const closed = await tx.case.findUniqueOrThrow({ where: { id: d.id }, select: { flags: true } });
    await tx.case.update({ where: { id: d.id }, data: { flags: [...new Set([...closed.flags, "DOUBTFUL_CLOSURE"])] } });
    await raiseAlerts(tx, [
      {
        type: "FALSE_CLOSURE",
        level: "WARNING",
        dedupeKey: `suggestion:${s.id}:${d.bureauId}`,
        caseId: d.id,
        bureauId: d.bureauId,
        message: `Doubtful closure: ${created.caseNo} is a new complaint on the same issue soon after ${d.caseNo} was disposed.`,
      },
    ]);
    await logEvent(tx, {
      type: "CLOSURE_DOUBTFUL",
      caseId: d.id,
      institutionId: created.institutionId,
      bureauId: d.bureauId,
      remarks: `New complaint ${created.caseNo} on the same issue. Review this closure.`,
      payload: { suggestionId: s.id, newCaseId: created.id },
      at,
    });
  }
}

/** Records each relation as a pending suggestion, alerts the bureaus involved, and logs it. */
async function raiseSuggestions(
  tx: Tx,
  created: { id: string; caseNo: string; institutionId: string | null },
  bureau: { id: string; name: string },
  relations: Relation[],
  at: Date,
) {
  for (const r of relations) {
    const s = await tx.suggestion.create({
      data: {
        type: r.type,
        caseAId: created.id,
        caseBId: r.other.id,
        institutionId: created.institutionId,
        confidence: r.confidence,
        reasons: r.reasons,
      },
    });
    const title = r.type === "OVERLAP" ? "Potential overlapping cases – coordination required" : "Possible duplicate";
    const bureaus = r.type === "OVERLAP" ? [bureau.id, r.other.bureau.id] : [bureau.id];
    await raiseAlerts(
      tx,
      bureaus.map((b) => ({
        type: r.type,
        level: r.type === "OVERLAP" ? ("WARNING" as const) : ("INFO" as const),
        dedupeKey: `suggestion:${s.id}:${b}`,
        caseId: b === bureau.id ? created.id : r.other.id,
        bureauId: b,
        message: `${title}: ${created.caseNo} and ${r.other.caseNo} (${r.confidence}% confidence).`,
      })),
    );
  }
  // Raised by the system, so no actor; the officer decides in the overlaps inbox.
  await logEvent(tx, {
    type: "SUGGESTIONS_RAISED",
    caseId: created.id,
    institutionId: created.institutionId,
    bureauId: bureau.id,
    remarks: relations
      .map((r) => `${r.type === "OVERLAP" ? "Possible overlap" : "Possible duplicate"} with ${r.other.caseNo}`)
      .join("; "),
    payload: { relations: relations.map((r) => ({ type: r.type, caseId: r.other.id, confidence: r.confidence })) },
    at,
  });
}

export async function assignCase(user: CurrentUser, id: string, assigneeId: string, remarks?: string) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    const assignee = await tx.user.findUnique({ where: { id: assigneeId } });
    const fits =
      assignee?.isActive &&
      ((OFFICER_ROLES.includes(assignee.role) && assignee.bureauId === c.bureauId) ||
        (assignee.role === "REGIONAL_OFFICER" && assignee.regionId === (c.institution?.regionId ?? null)));
    if (!assignee || !fits) throw errors.badRequest("Choose an officer of the handling bureau.", { assigneeId: "Not an officer of this bureau" });
    return transition(tx, user, c, "ASSIGN", {
      eventType: "ASSIGNED",
      remarks: remarks ?? `Assigned to ${assignee.name}.`,
      payload: { assigneeId: assignee.id, assigneeName: assignee.name },
      data: { assignedToId: assignee.id },
    });
  }, TX_OPTIONS);
}

const actionEvent: Record<RecordActionInput["kind"], string> = {
  START: "STARTED",
  NOTICE_SENT: "NOTICE_SENT",
  REPLY_RECEIVED: "REPLY_RECEIVED",
  NOTE: "REMARK",
};

export async function recordAction(user: CurrentUser, id: string, input: RecordActionInput) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    // Starting work on an unassigned case names the officer who started it.
    const selfAssign = input.kind === "START" && !c.assignedToId ? { assignedToId: user.id } : {};
    return transition(tx, user, c, input.kind, { eventType: actionEvent[input.kind], remarks: input.remarks, data: selfAssign });
  }, TX_OPTIONS);
}

export type FinalActionResult = { id: string; status: CaseStatus; held: boolean; ackRequestId?: string };

/**
 * Coordination before action (blueprint rules 3 and 4). For a case in a group:
 *  - another bureau's linked case still open, or this bureau is an observer: the officer must
 *    first see the warning and give a reason (409 ACTION_CONFLICT otherwise);
 *  - observer: the action is held as an acknowledgement request for the lead bureau.
 */
async function coordinationGate(
  tx: Tx,
  user: CurrentUser,
  c: Locked,
  action: "DISPOSE" | "TRANSFER",
  ack: ConflictAck,
  heldPayload: Record<string, unknown>,
): Promise<{ held: FinalActionResult } | { conflict: Record<string, unknown> | null }> {
  if (!c.groupId) return { conflict: null };
  const group = await tx.caseGroup.findUniqueOrThrow({
    where: { id: c.groupId },
    include: { leadBureau: { select: { id: true, name: true } } },
  });
  const openElsewhere = await tx.case.findMany({
    where: { groupId: c.groupId, id: { not: c.id }, bureauId: { not: c.bureauId }, status: { not: "DISPOSED" } },
    select: { id: true, caseNo: true, status: true, bureau: { select: { name: true } } },
  });
  const observer = Boolean(group.leadBureauId && group.leadBureauId !== c.bureauId);
  if (openElsewhere.length === 0 && !observer) return { conflict: null };

  if (!ack.confirmConflict || !ack.conflictReason) {
    throw errors.conflict(
      "ACTION_CONFLICT",
      observer
        ? `Your bureau is an observer on this group. ${group.leadBureau?.name} leads it and must acknowledge this action first.`
        : "A linked case in another bureau is still open.",
      {
        cases: openElsewhere.map((o) => ({ id: o.id, caseNo: o.caseNo, status: o.status, bureau: o.bureau.name })),
        lead: group.leadBureau,
        needsAck: observer,
        groupId: c.groupId,
      },
    );
  }

  const conflict = { reason: ack.conflictReason, openCases: openElsewhere.map((o) => o.caseNo) };
  if (!observer) return { conflict };

  const pending = await tx.ackRequest.findFirst({ where: { caseId: c.id, status: "PENDING" } });
  if (pending) throw errors.conflict("ACK_PENDING", "A request for this case is already waiting for the lead bureau.");

  const at = await now();
  const request = await tx.ackRequest.create({
    data: {
      groupId: c.groupId,
      caseId: c.id,
      action,
      payload: { ...heldPayload, conflictReason: ack.conflictReason } as Prisma.InputJsonValue,
      requestedById: user.id,
    },
  });
  await raiseAlerts(tx, [
    {
      type: "ACK_REQUEST",
      level: "WARNING",
      dedupeKey: `ack:${request.id}`,
      caseId: c.id,
      groupId: c.groupId,
      bureauId: group.leadBureauId!,
      message: `${user.bureau?.name ?? user.name} asks to ${action === "DISPOSE" ? "dispose" : "transfer"} ${c.caseNo}. Acknowledge or discuss.`,
    },
  ]);
  await tx.case.update({
    where: { id: c.id },
    data: { lastActionAt: at, lastActionText: `${action === "DISPOSE" ? "Disposal" : "Transfer"} held for the lead bureau's acknowledgement.` },
  });
  await logEvent(tx, {
    type: "ACK_REQUESTED",
    caseId: c.id,
    institutionId: c.institutionId,
    actorId: user.id,
    bureauId: user.bureau?.id ?? c.bureauId,
    remarks: ack.conflictReason,
    payload: { groupId: c.groupId, ackRequestId: request.id, action, held: heldPayload },
    at,
  });
  return { held: { id: c.id, status: c.status, held: true, ackRequestId: request.id } };
}

type TransferInputs = { toBureauId: string; reason: string };
type DisposeInputs = { outcome: string; outcomeType?: OutcomeType; remarks?: string };

async function doTransfer(tx: Tx, user: CurrentUser, c: Locked, input: TransferInputs, extra: Record<string, unknown> = {}) {
  if (input.toBureauId === c.bureauId) throw errors.badRequest("The case is already with this bureau.", { toBureauId: "Choose another bureau" });
  const [from, to] = await Promise.all([
    tx.bureau.findUnique({ where: { id: c.bureauId } }),
    tx.bureau.findUnique({ where: { id: input.toBureauId } }),
  ]);
  if (!to) throw errors.badRequest("Unknown bureau.", { toBureauId: "Unknown bureau" });
  const at = await now();
  await tx.transfer.create({ data: { caseId: c.id, fromBureauId: c.bureauId, toBureauId: input.toBureauId, reason: input.reason, sentAt: at } });
  const updated = await transition(tx, user, c, "TRANSFER", {
    eventType: "TRANSFERRED",
    remarks: input.reason,
    eventBureauId: c.bureauId,
    payload: { fromBureau: from?.code, toBureau: to.code, ...extra },
    data: { bureauId: input.toBureauId, assignedToId: null, flags: c.flags.filter((f) => f !== "ORPHAN") },
  });
  if (c.groupId) await syncGroupFlags(tx, c.groupId);
  return updated;
}

const CLEARED_ON_DISPOSAL = ["BEYOND_SLA", "ESCALATED", "ORPHAN"];

async function doDispose(tx: Tx, user: CurrentUser, c: Locked, input: DisposeInputs, extra: Record<string, unknown> = {}) {
  const outcomeType = input.outcomeType ?? "OTHER";
  const updated = await transition(tx, user, c, "DISPOSE", {
    eventType: "DISPOSED",
    remarks: input.remarks ?? input.outcome,
    payload: { outcome: input.outcome, outcomeType, ...extra },
    data: {
      outcome: input.outcome,
      outcomeType,
      disposedOn: toDateOnly(await now()),
      flags: c.flags.filter((f) => !CLEARED_ON_DISPOSAL.includes(f)),
    },
  });
  if (c.groupId) await syncContradictions(tx, c.groupId, await now());
  return updated;
}

export async function transferCase(user: CurrentUser, id: string, input: TransferInputs & ConflictAck): Promise<FinalActionResult> {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    assertAllowed(user, c, "TRANSFER");
    const gate = await coordinationGate(tx, user, c, "TRANSFER", input, { toBureauId: input.toBureauId, reason: input.reason });
    if ("held" in gate) return gate.held;
    const updated = await doTransfer(tx, user, c, input, gate.conflict ? { conflict: gate.conflict } : {});
    return { id: updated.id, status: updated.status, held: false };
  }, TX_OPTIONS);
}

export async function acceptTransfer(user: CurrentUser, id: string, remarks?: string) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    const pending = await tx.transfer.findFirst({ where: { caseId: id, acceptedAt: null }, orderBy: { sentAt: "desc" } });
    if (!pending) throw errors.conflict("NO_PENDING_TRANSFER", "There is no transfer waiting to be accepted.");
    const at = await now();
    await tx.transfer.update({ where: { id: pending.id }, data: { acceptedAt: at, acceptedById: user.id } });
    const updated = await transition(tx, user, c, "ACCEPT", {
      eventType: "TRANSFER_ACCEPTED",
      remarks: remarks ?? "Transfer accepted.",
      data: { assignedToId: user.id, flags: c.flags.filter((f) => f !== "ORPHAN") },
    });
    if (c.groupId) await syncGroupFlags(tx, c.groupId);
    return updated;
  }, TX_OPTIONS);
}

export async function disposeCase(user: CurrentUser, id: string, input: DisposeInputs & ConflictAck): Promise<FinalActionResult> {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    assertAllowed(user, c, "DISPOSE");
    const gate = await coordinationGate(tx, user, c, "DISPOSE", input, { outcome: input.outcome, outcomeType: input.outcomeType, remarks: input.remarks });
    if ("held" in gate) return gate.held;
    const updated = await doDispose(tx, user, c, input, gate.conflict ? { conflict: gate.conflict } : {});
    return { id: updated.id, status: updated.status, held: false };
  }, TX_OPTIONS);
}

/**
 * Runs an observer's held final action once the lead bureau (or senior management) acknowledges
 * it. The requesting officer stays the actor; the acknowledgement is recorded with it.
 */
export async function executeHeldAction(
  tx: Tx,
  ack: { id: string; caseId: string; action: string; payload: unknown; requestedById: string },
  decider: CurrentUser,
) {
  const requester = await userById(ack.requestedById, tx);
  if (!requester) throw errors.conflict("REQUESTER_INACTIVE", "The officer who asked for this action is no longer active.");
  const c = await lockCase(tx, ack.caseId);
  const extra = { ackRequestId: ack.id, acknowledgedBy: decider.name, acknowledgedById: decider.id };
  const p = ack.payload as Record<string, string | undefined>;
  if (ack.action === "DISPOSE") {
    return doDispose(tx, requester, c, { outcome: p.outcome!, outcomeType: p.outcomeType as OutcomeType | undefined, remarks: p.remarks }, extra);
  }
  if (ack.action === "TRANSFER") return doTransfer(tx, requester, c, { toBureauId: p.toBureauId!, reason: p.reason! }, extra);
  throw errors.conflict("UNKNOWN_ACTION", "This held action cannot be run.");
}

export async function reopenInTx(tx: Tx, user: CurrentUser, id: string, reason: string) {
  const c = await lockCase(tx, id);
  const updated = await transition(tx, user, c, "REOPEN", {
    eventType: "REOPENED",
    remarks: reason,
    payload: { previousOutcome: c.outcome, previousOutcomeType: c.outcomeType },
    data: {
      outcome: null,
      outcomeType: null,
      disposedOn: null,
      flags: c.flags.filter((f) => f !== "DOUBTFUL_CLOSURE" && f !== "CONTRADICTION"),
    },
  });
  if (c.groupId) await syncContradictions(tx, c.groupId, await now());
  return updated;
}

export async function reopenCase(user: CurrentUser, id: string, reason: string) {
  return prisma.$transaction((tx) => reopenInTx(tx, user, id, reason), TX_OPTIONS);
}

/** Documents never change the status; they still go through the case lock and the event log. */
export async function addDocument(
  user: CurrentUser,
  id: string,
  doc: { name: string; fileKey: string; sha256: string },
) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    if (!canWorkOnCase(user, { bureauId: c.bureauId, regionId: c.institution?.regionId ?? null })) {
      throw errors.forbidden("Only the bureau handling this case can upload documents.");
    }
    const at = await now();
    const created = await tx.document.create({ data: { caseId: id, ...doc, uploadedById: user.id } });
    await tx.case.update({ where: { id }, data: { lastActionAt: at, lastActionText: `Document uploaded: ${doc.name}` } });
    await logEvent(tx, {
      type: "DOCUMENT_UPLOADED",
      caseId: id,
      institutionId: c.institutionId,
      actorId: user.id,
      bureauId: user.bureau?.id ?? c.bureauId,
      remarks: `Uploaded ${doc.name}`,
      payload: { documentId: created.id, name: doc.name, sha256: doc.sha256 },
      at,
    });
    return created;
  }, TX_OPTIONS);
}

/** An officer has checked a flagged complaint and found it genuine. Status does not change. */
export async function verifyCase(user: CurrentUser, id: string, remarks: string) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    if (!canWorkOnCase(user, { bureauId: c.bureauId, regionId: c.institution?.regionId ?? null })) {
      throw errors.forbidden("Only the bureau handling this case can verify it.");
    }
    if (!c.flags.includes("CHECK_GENUINE")) throw errors.conflict("NOT_FLAGGED", "This case is not waiting for verification.");
    const at = await now();
    const before = (c.verification ?? {}) as { reasons?: string[] };
    await tx.case.update({
      where: { id },
      data: {
        flags: c.flags.filter((f) => f !== "CHECK_GENUINE"),
        verification: { status: "VERIFIED", reasons: before.reasons ?? [], by: user.name, at: at.toISOString(), remarks },
        lastActionAt: at,
        lastActionText: `Verified: ${remarks}`,
      },
    });
    await resolveAlerts(tx, { dedupeKey: `genuine:${id}` });
    await logEvent(tx, {
      type: "VERIFIED",
      caseId: id,
      institutionId: c.institutionId,
      actorId: user.id,
      bureauId: user.bureau?.id ?? c.bureauId,
      remarks,
      payload: { reasons: before.reasons ?? [] },
      at,
    });
    return { id, verified: true };
  }, TX_OPTIONS);
}

export async function getDocument(user: CurrentUser, caseId: string, docId: string) {
  assertId(caseId, "Case");
  assertId(docId, "Document");
  const doc = await prisma.document.findFirst({ where: { id: docId, caseId, case: visibleWhere(user) } });
  if (!doc) throw errors.notFound("Document");
  return doc;
}
