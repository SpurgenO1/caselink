import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { TransferInput } from "@/lib/schemas";
import { transferCase } from "@/lib/services/cases";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { toBureauId, reason } = await parseBody(req, TransferInput);
  const updated = await transferCase(user, id, toBureauId, reason);
  return { id: updated.id, status: updated.status };
});
