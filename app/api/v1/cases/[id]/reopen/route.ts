import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ReopenInput } from "@/lib/schemas";
import { reopenCase } from "@/lib/services/cases";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { reason } = await parseBody(req, ReopenInput);
  const updated = await reopenCase(user, id, reason);
  return { id: updated.id, status: updated.status };
});
