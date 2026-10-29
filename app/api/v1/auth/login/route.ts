import { parseBody, route } from "@/lib/api";
import { LoginInput } from "@/lib/schemas";
import { signIn } from "@/lib/services/auth";

export const POST = route(async (req) => {
  const { email, password } = await parseBody(req, LoginInput);
  const user = await signIn(email, password);
  return { id: user.id, role: user.role };
});
