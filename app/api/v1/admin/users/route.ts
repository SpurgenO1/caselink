import { parseBody, route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { CreateUserInput } from "@/lib/schemas";
import { createUser, listUsers } from "@/lib/services/admin";

export const GET = route(async () => {
  await requireRole("ADMIN");
  return listUsers();
});

export const POST = route(async (req) => {
  const user = await requireRole("ADMIN");
  const created = await createUser(user, await parseBody(req, CreateUserInput));
  return { id: created.id };
});
