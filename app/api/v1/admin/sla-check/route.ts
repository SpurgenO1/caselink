import { route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { runSlaCheckNow } from "@/lib/services/admin";

/** "Run SLA check now" in Admin. */
export const POST = route(async () => {
  await requireRole("ADMIN");
  return runSlaCheckNow();
});
