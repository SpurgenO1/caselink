import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ReviewClosureInput } from "@/lib/schemas";
import { reopenDoubtfulClosure } from "@/lib/services/suggestions";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { reason } = await parseBody(req, ReviewClosureInput);
  return reopenDoubtfulClosure(user, id, reason);
});
