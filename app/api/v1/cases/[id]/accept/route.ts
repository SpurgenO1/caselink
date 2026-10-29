import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AcceptInput } from "@/lib/schemas";
import { acceptTransfer } from "@/lib/services/cases";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { remarks } = await parseBody(req, AcceptInput);
  const updated = await acceptTransfer(user, id, remarks);
  return { id: updated.id, status: updated.status };
});
