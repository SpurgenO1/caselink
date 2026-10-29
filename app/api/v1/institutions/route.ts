import { z } from "zod";
import { parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { searchInstitutions } from "@/lib/services/institutions";

const Query = z.object({ q: z.string().trim().min(2, "Type at least 2 characters").max(200) });

export const GET = route(async (req) => {
  const user = await requireUser();
  const { q } = parseQuery(req, Query);
  return searchInstitutions(user, q);
});
