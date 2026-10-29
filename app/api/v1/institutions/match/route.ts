import { parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { InstitutionMatchQuery } from "@/lib/schemas";
import { matchForUser } from "@/lib/services/institutions";

/** Live "Did you mean…" while the officer types (the form debounces by 300 ms). */
export const GET = route(async (req) => matchForUser(await requireUser(), parseQuery(req, InstitutionMatchQuery)));
