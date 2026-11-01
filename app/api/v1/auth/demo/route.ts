import { after } from "next/server";
import { parseBody, route } from "@/lib/api";
import { notifyDemoVisit } from "@/lib/notify";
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
  // Sent after the response, so the push never slows the sign-in down.
  after(() => notifyDemoVisit(req, user.role));
  return { id: user.id, role: user.role };
});
