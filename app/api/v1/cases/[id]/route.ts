import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getCase } from "@/lib/services/cases";

export const GET = route<{ id: string }>(async (_req, { id }) => getCase(await requireUser(), id));
