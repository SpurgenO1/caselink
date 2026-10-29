import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AssignInput } from "@/lib/schemas";
import { assignCase } from "@/lib/services/cases";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { assigneeId, remarks } = await parseBody(req, AssignInput);
  const updated = await assignCase(user, id, assigneeId, remarks);
  return { id: updated.id, status: updated.status };
});
