import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ConfirmLeadInput } from "@/lib/schemas";
import { confirmLead } from "@/lib/services/groups";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { bureauId, remarks } = await parseBody(req, ConfirmLeadInput);
  return confirmLead(user, id, bureauId, remarks);
});
