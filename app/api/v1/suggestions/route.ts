import { parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { SuggestionListQuery } from "@/lib/schemas";
import { listSuggestions } from "@/lib/services/suggestions";

export const GET = route(async (req) => listSuggestions(await requireUser(), parseQuery(req, SuggestionListQuery)));
