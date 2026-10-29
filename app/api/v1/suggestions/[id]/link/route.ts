import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { DecideSuggestionInput } from "@/lib/schemas";
import { linkSuggestion } from "@/lib/services/suggestions";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { remarks } = await parseBody(req, DecideSuggestionInput);
  return linkSuggestion(user, id, remarks);
});
