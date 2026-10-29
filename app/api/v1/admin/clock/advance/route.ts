import { parseBody, route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { AdvanceClockInput } from "@/lib/schemas";
import { advanceClock } from "@/lib/services/admin";

/** Moves the demo clock forward, then runs the SLA check. */
export const POST = route(async (req) => {
  const user = await requireRole("ADMIN");
  const { days } = await parseBody(req, AdvanceClockInput);
  return advanceClock(user, days);
});
