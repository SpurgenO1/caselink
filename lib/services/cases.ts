import type { CaseStatus, Prisma } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import { canWorkOnCase, CASE_WORKER_ROLES, OFFICER_ROLES, regionScope, type CurrentUser } from "@/lib/auth";
import { addDays, daysBetween, now, toDateOnly } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { slaDueDate } from "@/lib/engines/sla/due";
import { computeNextAction } from "@/lib/engines/sla/next-action";
import { extractFingerprint } from "@/lib/engines/matching/fingerprint";
import { matchInstitution } from "@/lib/engines/matching/match";
import { findRelations, type Relation } from "@/lib/engines/matching/relations";
import { raiseAlerts } from "@/lib/services/alerts";
import { getSetting } from "@/lib/services/settings";
import {
  actionLabel,
  caseActions,
  nextStatus,
  statusLabel,
  type CaseAction,
  type CaseListQuery,
  type CasePreviewInput,
  type CreateCaseInput,
  type FingerprintInput,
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
} satisfies Prisma.CaseInclude;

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
  if (q.from) and.push({ receivedOn: { gte: new Date(q.from) } });
  if (q.to) and.push({ receivedOn: { lte: new Date(q.to) } });
  if (q.view === "my-bureau" && user.bureau) and.push({ bureauId: user.bureau.id });
  if (q.view === "beyond-sla") and.push({ status: { not: "DISPOSED" }, slaDueOn: { lt: today } });
  if (q.view === "linked") and.push({ groupId: { not: null } });

  const where: Prisma.CaseWhereInput = { AND: and };
  const [total, rows, detection] = await Promise.all([
    prisma.case.count({ where }),
    prisma.case.findMany({
      where,
      include: listInclude,
      orderBy: [{ receivedOn: "desc" }, { caseNo: "desc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    getSetting("detection"),
  ]);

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
    allowedActions: caseActions.filter((a) => nextStatus(a, c.status) && mayDo(user, a, kase)),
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

/** Checks permission and the lifecycle, then updates the case and logs the event. */
async function transition(tx: Tx, user: CurrentUser, c: Locked, action: CaseAction, change: Change) {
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
  return { fingerprint: extracted, candidates, relations };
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

    // Case numbers run per bureau per year: PGRC/2026/0042.
    const prefix = `${bureau.code}/${at.getUTCFullYear()}/`;
    await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${prefix}))`;
    const last = await tx.case.findFirst({ where: { caseNo: { startsWith: prefix } }, orderBy: { caseNo: "desc" } });
    const n = last ? Number(last.caseNo.slice(prefix.length)) + 1 : 1;
    const caseNo = `${prefix}${String(n).padStart(4, "0")}`;
    const slaDue = await slaDueDate(tx, bureauId, input.category, receivedOn);

    const created = await tx.case.create({
      data: {
        caseNo,
        institutionId: input.institutionId ?? null,
        rawInstitutionName: input.rawInstitutionName,
        receivedOn: toDateOnly(receivedOn),
        source: input.source,
        category: input.category,
        subject: input.subject,
        description: input.description,
        bureauId,
        status: "RECEIVED",
        lastActionAt: at,
        lastActionText: "Case registered.",
        slaDueOn: slaDue,
        expectedDisposalOn: slaDue,
        institutionMatch: institutionMatch ?? undefined,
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
        editedById: input.fingerprint ? user.id : null,
      },
    });
    await logEvent(tx, {
      type: "CREATED",
      caseId: created.id,
      institutionId: created.institutionId,
      actorId: user.id,
      bureauId,
      toStatus: "RECEIVED",
      remarks: "Case registered.",
      payload: { caseNo, source: input.source, rawInstitutionName: input.rawInstitutionName, institutionMatch },
      at,
    });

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
          },
          detection,
          matching,
        )
      : [];
    if (relations.length) await raiseSuggestions(tx, created, bureau, relations, at);

    return { ...created, suggestions: relations.length };
  }, TX_OPTIONS);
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

export async function transferCase(user: CurrentUser, id: string, toBureauId: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    if (toBureauId === c.bureauId) throw errors.badRequest("The case is already with this bureau.", { toBureauId: "Choose another bureau" });
    const [from, to] = await Promise.all([
      tx.bureau.findUnique({ where: { id: c.bureauId } }),
      tx.bureau.findUnique({ where: { id: toBureauId } }),
    ]);
    if (!to) throw errors.badRequest("Unknown bureau.", { toBureauId: "Unknown bureau" });
    // Phase 3: the Lead Bureau Protocol and action-conflict check run here before a final action.
    const at = await now();
    await tx.transfer.create({ data: { caseId: c.id, fromBureauId: c.bureauId, toBureauId, reason, sentAt: at } });
    return transition(tx, user, c, "TRANSFER", {
      eventType: "TRANSFERRED",
      remarks: reason,
      eventBureauId: c.bureauId,
      payload: { fromBureau: from?.code, toBureau: to.code },
      data: { bureauId: toBureauId, assignedToId: null, flags: c.flags.filter((f) => f !== "ORPHAN") },
    });
  }, TX_OPTIONS);
}

export async function acceptTransfer(user: CurrentUser, id: string, remarks?: string) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    const pending = await tx.transfer.findFirst({ where: { caseId: id, acceptedAt: null }, orderBy: { sentAt: "desc" } });
    if (!pending) throw errors.conflict("NO_PENDING_TRANSFER", "There is no transfer waiting to be accepted.");
    const at = await now();
    await tx.transfer.update({ where: { id: pending.id }, data: { acceptedAt: at, acceptedById: user.id } });
    return transition(tx, user, c, "ACCEPT", {
      eventType: "TRANSFER_ACCEPTED",
      remarks: remarks ?? "Transfer accepted.",
      data: { assignedToId: user.id, flags: c.flags.filter((f) => f !== "ORPHAN") },
    });
  }, TX_OPTIONS);
}

const CLEARED_ON_DISPOSAL = ["BEYOND_SLA", "ESCALATED", "ORPHAN"];

export async function disposeCase(user: CurrentUser, id: string, outcome: string, remarks?: string) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    // Phase 3: the Lead Bureau Protocol and action-conflict check run here before a final action.
    return transition(tx, user, c, "DISPOSE", {
      eventType: "DISPOSED",
      remarks: remarks ?? outcome,
      payload: { outcome },
      data: {
        outcome,
        disposedOn: toDateOnly(await now()),
        flags: c.flags.filter((f) => !CLEARED_ON_DISPOSAL.includes(f)),
      },
    });
  }, TX_OPTIONS);
}

export async function reopenCase(user: CurrentUser, id: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    const c = await lockCase(tx, id);
    return transition(tx, user, c, "REOPEN", {
      eventType: "REOPENED",
      remarks: reason,
      payload: { previousOutcome: c.outcome },
      data: { outcome: null, disposedOn: null, flags: c.flags.filter((f) => f !== "DOUBTFUL_CLOSURE") },
    });
  }, TX_OPTIONS);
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

export async function getDocument(user: CurrentUser, caseId: string, docId: string) {
  assertId(caseId, "Case");
  assertId(docId, "Document");
  const doc = await prisma.document.findFirst({ where: { id: docId, caseId, case: visibleWhere(user) } });
  if (!doc) throw errors.notFound("Document");
  return doc;
}
