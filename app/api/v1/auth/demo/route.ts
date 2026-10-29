import { parseBody, route } from "@/lib/api";
import { DemoLoginInput } from "@/lib/schemas";
import { demoCardsEnabled, listDemoAccounts, signInAsRole } from "@/lib/services/auth";

/** Which role cards the login page may show (fictional demo officers only). */
export const GET = route(async () => {
  const accounts = await listDemoAccounts();
  return { enabled: demoCardsEnabled(), roles: accounts.map((a) => a.role), accounts };
});

export const POST = route(async (req) => {
  const { role } = await parseBody(req, DemoLoginInput);
  const user = await signInAsRole(role);
  return { id: user.id, role: user.role };
});
