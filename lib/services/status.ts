import { prisma } from "@/lib/db";
import { now, offsetDays } from "@/lib/clock";
import { getSetting } from "@/lib/services/settings";
import { authMode } from "@/lib/session";

/** Health check for demo day. Counts only, never case content. */
export async function getStatus() {
  try {
    const [institutions, cases, events, suggestions, alerts, users] = await Promise.all([
      prisma.institution.count(),
      prisma.case.count(),
      prisma.caseEvent.count(),
      prisma.suggestion.count(),
      prisma.alert.count(),
      prisma.user.count(),
    ]);
    return {
      database: "connected" as const,
      authMode: authMode(),
      clock: { now: (await now()).toISOString(), offsetDays: await offsetDays() },
      lastSlaRunAt: await getSetting("last_sla_run_at"),
      counts: { institutions, cases, events, suggestions, alerts, users },
      // Yes/no only, so the team can tell whether visit alerts are switched on.
      visitAlerts: { push: Boolean(process.env.NOTIFY_URL), email: Boolean(process.env.NOTIFY_EMAIL && process.env.RESEND_API_KEY) },
    };
  } catch (err) {
    console.error(err);
    return { database: "unreachable" as const, authMode: authMode() };
  }
}
