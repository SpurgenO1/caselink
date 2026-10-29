import { route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { verifyAudit } from "@/lib/services/admin";

/** Recomputes the whole hash chain. Senior management and admins (roles table). */
export const GET = route(async () => {
  await requireRole("ADMIN", "SENIOR_MANAGEMENT");
  return verifyAudit();
});
