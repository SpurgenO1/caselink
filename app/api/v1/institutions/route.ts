import { parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { InstitutionListQuery } from "@/lib/schemas";
import { listInstitutions } from "@/lib/services/institutions";

export const GET = route(async (req) => listInstitutions(await requireUser(), parseQuery(req, InstitutionListQuery)));
