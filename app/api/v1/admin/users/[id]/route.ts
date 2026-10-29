import { parseBody, route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { UpdateUserInput } from "@/lib/schemas";
import { updateUser } from "@/lib/services/admin";

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const user = await requireRole("ADMIN");
  const updated = await updateUser(user, id, await parseBody(req, UpdateUserInput));
  return { id: updated.id };
});
