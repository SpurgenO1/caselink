import { parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { ReplayQuery } from "@/lib/schemas";
import { replayInstitution } from "@/lib/services/institutions";

/** Timeline Replay: the institution's cross-bureau state at the end of ?date=YYYY-MM-DD. */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  return replayInstitution(user, id, parseQuery(req, ReplayQuery).date);
});
