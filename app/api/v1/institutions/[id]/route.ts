import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getInstitution } from "@/lib/services/institutions";

export const GET = route<{ id: string }>(async (_req, { id }) => getInstitution(await requireUser(), id));
