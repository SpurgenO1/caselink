import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AckDecisionInput } from "@/lib/schemas";
import { rejectAck } from "@/lib/services/ack-requests";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { remarks } = await parseBody(req, AckDecisionInput);
  return rejectAck(user, id, remarks);
});
