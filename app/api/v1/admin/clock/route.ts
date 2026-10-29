import { route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { getClock } from "@/lib/services/admin";

export const GET = route(async () => {
  await requireRole("ADMIN");
  return getClock();
});
