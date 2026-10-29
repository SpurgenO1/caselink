import { prisma } from "@/lib/db";
import { errors } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth";
import { clearClockCache, now, offsetDays } from "@/lib/clock";
import { logEvent } from "@/lib/engines/audit/log";
import { runChecks } from "@/lib/engines/sla/check";
import { getSetting, setSetting } from "@/lib/services/settings";
import type { SlaRuleInput } from "@/lib/schemas";

// Admin: demo clock and SLA rules. Every change is logged; the clock runs the SLA check after moving.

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
