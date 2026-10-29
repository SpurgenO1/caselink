import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ProposeLeadInput } from "@/lib/schemas";
import { proposeLead } from "@/lib/services/groups";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { bureauId, remarks } = await parseBody(req, ProposeLeadInput);
  return proposeLead(user, id, bureauId, remarks);
});
