import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { RecordActionInput } from "@/lib/schemas";
import { recordAction } from "@/lib/services/cases";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const updated = await recordAction(user, id, await parseBody(req, RecordActionInput));
  return { id: updated.id, status: updated.status };
});
