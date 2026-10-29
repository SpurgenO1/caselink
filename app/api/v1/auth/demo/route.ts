import { parseBody, route } from "@/lib/api";
import { DemoLoginInput } from "@/lib/schemas";
import { DEMO_ACCOUNTS, demoCardsEnabled, signInAsRole } from "@/lib/services/auth";

/** Which role cards the login page may show. */
export const GET = route(async () => ({
  enabled: demoCardsEnabled(),
  roles: demoCardsEnabled() ? Object.keys(DEMO_ACCOUNTS) : [],
}));

export const POST = route(async (req) => {
  const { role } = await parseBody(req, DemoLoginInput);
  const user = await signInAsRole(role);
  return { id: user.id, role: user.role };
});
