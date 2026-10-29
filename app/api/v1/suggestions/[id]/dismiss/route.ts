import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { DecideSuggestionInput } from "@/lib/schemas";
import { dismissSuggestion } from "@/lib/services/suggestions";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { remarks } = await parseBody(req, DecideSuggestionInput);
  return dismissSuggestion(user, id, remarks);
});
