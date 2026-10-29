import { parseBody, parseQuery, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { CaseListQuery, CreateCaseInput } from "@/lib/schemas";
import { createCase, listCases } from "@/lib/services/cases";

export const GET = route(async (req) => listCases(await requireUser(), parseQuery(req, CaseListQuery)));

export const POST = route(async (req) => {
  const user = await requireUser();
  const created = await createCase(user, await parseBody(req, CreateCaseInput));
  return { id: created.id, caseNo: created.caseNo, suggestions: created.suggestions };
});
