import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getLookups } from "@/lib/services/lookups";

export const GET = route(async () => {
  await requireUser();
  return getLookups();
});
