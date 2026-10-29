import { route } from "@/lib/api";
import { signOut } from "@/lib/services/auth";

export const POST = route(async () => {
  await signOut();
  return { ok: true };
});
