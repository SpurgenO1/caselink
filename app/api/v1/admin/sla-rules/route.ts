import { parseBody, route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { SaveSlaRulesInput } from "@/lib/schemas";
import { listSlaRules, saveSlaRules } from "@/lib/services/admin";

export const GET = route(async () => {
  await requireRole("ADMIN");
  return listSlaRules();
});

export const PUT = route(async (req) => {
  const user = await requireRole("ADMIN");
  const { rules } = await parseBody(req, SaveSlaRulesInput);
  return saveSlaRules(user, rules);
});
