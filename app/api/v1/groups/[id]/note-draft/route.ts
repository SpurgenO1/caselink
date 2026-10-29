import { parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { NoteDraftQuery } from "@/lib/schemas";
import { getNoteDraft } from "@/lib/services/groups";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  return getNoteDraft(user, id, parseQuery(req, NoteDraftQuery).to);
});
