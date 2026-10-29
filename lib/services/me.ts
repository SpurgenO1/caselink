import { prisma } from "@/lib/db";
import { now, offsetDays } from "@/lib/clock";
import type { CurrentUser } from "@/lib/auth";
import { myAlertsWhere } from "@/lib/services/alerts";

/** Everything the app shell needs: who is signed in, the demo date, and the sidebar badges. */
export async function getMe(user: CurrentUser) {
  const [at, offset, overlaps, alerts] = await Promise.all([
    now(),
    offsetDays(),
    prisma.suggestion.count({ where: { status: "PENDING" } }),
    prisma.alert.count({ where: myAlertsWhere(user) }),
  ]);
  return {
    user,
    clock: { now: at.toISOString(), offsetDays: offset },
    badges: { overlaps, alerts },
  };
}
