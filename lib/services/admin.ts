import { prisma } from "@/lib/db";
import { assertId, errors } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth";
import { clearClockCache, now, offsetDays } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { runChecks } from "@/lib/engines/sla/check";
import { verifyChain } from "@/lib/engines/audit/verify";
import { authMode } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSetting, setSetting } from "@/lib/services/settings";
import type { Role, SlaRuleInput } from "@/lib/schemas";

// Admin: demo clock, SLA rules, thresholds and keywords, users, audit verify. Every change is
// logged; moving the clock runs the SLA check.

export async function getClock() {
  return {
    now: (await now()).toISOString(),
    offsetDays: await offsetDays(),
    lastSlaRunAt: await getSetting("last_sla_run_at"),
  };
}

async function setOffset(user: CurrentUser, offset: number, label: string) {
  const before = await offsetDays();
  await prisma.$transaction(async (tx) => {
    await setSetting("clock_offset_days", offset, tx);
    clearClockCache();
    await logEvent(tx, {
      type: "CLOCK_CHANGED",
      actorId: user.id,
      remarks: label,
      payload: { from: before, to: offset },
    });
  });
  clearClockCache();
  const check = await runChecks();
  return { ...(await getClock()), check };
}

export async function advanceClock(user: CurrentUser, days: number) {
  const offset = (await offsetDays()) + days;
  return setOffset(user, offset, `Demo clock moved forward ${days} day${days === 1 ? "" : "s"} (now +${offset}).`);
}

export async function resetClock(user: CurrentUser) {
  return setOffset(user, 0, "Demo clock reset to real time.");
}

export async function runSlaCheckNow() {
  return runChecks();
}

export async function listSlaRules() {
  return prisma.slaRule.findMany({
    orderBy: [{ bureau: { code: "asc" } }, { category: "asc" }],
    include: { bureau: { select: { code: true, name: true } } },
  });
}

/** Saves the rules as given. Applies to cases registered from now on; existing SLA dates stay. */
export async function saveSlaRules(user: CurrentUser, rules: SlaRuleInput[]) {
  const keys = rules.map((r) => `${r.bureauId}:${r.category ?? ""}`);
  if (new Set(keys).size !== keys.length) {
    throw errors.badRequest("Each bureau can have only one rule per category.", { rules: "Duplicate rule" });
  }
  if (!rules.some((r) => r.category === null)) {
    throw errors.badRequest("Keep a default rule (no category) for each bureau.", { rules: "Missing default" });
  }
  return prisma.$transaction(async (tx) => {
    const before = await tx.slaRule.findMany();
    for (const r of rules) {
      const data = { bureauId: r.bureauId, category: r.category || null, dueDays: r.dueDays, warnBeforeDays: r.warnBeforeDays, escalation: r.escalation };
      if (r.id) await tx.slaRule.update({ where: { id: r.id }, data });
      else await tx.slaRule.create({ data });
    }
    await logEvent(tx, {
      type: "SLA_RULES_CHANGED",
      actorId: user.id,
      remarks: "SLA rules updated.",
      payload: { before: before.map((r) => ({ bureauId: r.bureauId, category: r.category, dueDays: r.dueDays, warnBeforeDays: r.warnBeforeDays })) },
    });
    return tx.slaRule.findMany({ include: { bureau: { select: { code: true, name: true } } }, orderBy: [{ bureauId: "asc" }, { category: "asc" }] });
  });
}

// ---------- thresholds and keywords ----------

export async function getAdminSettings() {
  const [matching, detection, fingerprint, priority, genuineness] = await Promise.all([
    getSetting("matching"),
    getSetting("detection"),
    getSetting("fingerprint"),
    getSetting("priority"),
    getSetting("genuineness"),
  ]);
  return { matching, detection, fingerprint, priority, genuineness };
}

export async function saveAdminSettings(user: CurrentUser, input: Partial<Awaited<ReturnType<typeof getAdminSettings>>>) {
  const keys = (["matching", "detection", "fingerprint", "priority", "genuineness"] as const).filter((k) => input[k]);
  if (!keys.length) throw errors.badRequest("Nothing to save.");
  await prisma.$transaction(async (tx) => {
    const before: Record<string, unknown> = {};
    for (const k of keys) {
      before[k] = await getSetting(k, tx);
      await setSetting(k, input[k] as never, tx);
    }
    await logEvent(tx, {
      type: "SETTINGS_CHANGED",
      actorId: user.id,
      remarks: `Settings changed: ${keys.join(", ")}.`,
      payload: { before, after: Object.fromEntries(keys.map((k) => [k, input[k]])) },
    });
  });
  // Read after the commit, so the response shows what was saved.
  return getAdminSettings();
}

// ---------- users ----------

export async function listUsers() {
  return prisma.user.findMany({
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
    include: { bureau: { select: { code: true, name: true } }, region: { select: { code: true, name: true } } },
  });
}

type UserShape = { role: Role; bureauId?: string | null; regionId?: string | null };

/** Officers belong to a bureau; regional officers to a region; admins to neither. */
function checkPlacement(u: UserShape) {
  if (["RB_OFFICER", "PGRC_OFFICER", "CELL_OFFICER"].includes(u.role) && !u.bureauId) {
    throw errors.badRequest("Bureau officers need a bureau.", { bureauId: "Choose a bureau" });
  }
  if (u.role === "REGIONAL_OFFICER" && !u.regionId) throw errors.badRequest("Regional officers need a region.", { regionId: "Choose a region" });
}

export async function createUser(
  admin: CurrentUser,
  input: { name: string; email: string; role: Role; bureauId?: string; regionId?: string; password?: string },
) {
  checkPlacement(input);
  if (await prisma.user.findUnique({ where: { email: input.email } })) {
    throw errors.badRequest("A user with this email already exists.", { email: "Already in use" });
  }
  let id: string | undefined;
  if (authMode() === "supabase") {
    const password = input.password ?? process.env.DEMO_PASSWORD;
    if (!password) throw errors.badRequest("Give a password for the new login.", { password: "Required" });
    const created = await createSupabaseAdminClient().auth.admin.createUser({ email: input.email, password, email_confirm: true });
    if (created.error) throw errors.badRequest(created.error.message, { email: created.error.message });
    id = created.data.user.id;
  }
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        ...(id ? { id } : {}),
        name: input.name,
        email: input.email,
        role: input.role,
        bureauId: input.bureauId ?? null,
        regionId: input.regionId ?? null,
      },
    });
    await logEvent(tx, {
      type: "USER_CREATED",
      actorId: admin.id,
      remarks: `User ${input.email} created as ${input.role}.`,
      payload: { userId: user.id, role: input.role },
    });
    return user;
  });
}

export async function updateUser(
  admin: CurrentUser,
  id: string,
  input: { name?: string; role?: Role; bureauId?: string | null; regionId?: string | null; isActive?: boolean },
) {
  assertId(id, "User");
  const current = await prisma.user.findUnique({ where: { id } });
  if (!current) throw errors.notFound("User");
  if (id === admin.id && (input.isActive === false || (input.role && input.role !== "ADMIN"))) {
    throw errors.badRequest("You cannot deactivate yourself or remove your own admin role.");
  }
  const next = { role: input.role ?? current.role, bureauId: input.bureauId !== undefined ? input.bureauId : current.bureauId, regionId: input.regionId !== undefined ? input.regionId : current.regionId };
  checkPlacement(next);
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id }, data: { ...input } });
    await logEvent(tx, {
      type: "USER_UPDATED",
      actorId: admin.id,
      remarks: `User ${current.email} updated.`,
      payload: { userId: id, before: { role: current.role, bureauId: current.bureauId, regionId: current.regionId, isActive: current.isActive }, after: input },
    });
    return user;
  });
}

// ---------- audit ----------

export async function verifyAudit() {
  const [result, latest] = await Promise.all([verifyChain(), prisma.caseEvent.findFirst({ orderBy: { seq: "desc" }, select: { seq: true, hash: true, at: true } })]);
  return { ...result, latest, verifiedAt: (await now()).toISOString() };
}
