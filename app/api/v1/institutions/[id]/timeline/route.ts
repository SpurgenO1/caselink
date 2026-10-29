import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getInstitutionTimeline } from "@/lib/services/institutions";

export const GET = route<{ id: string }>(async (_req, { id }) => getInstitutionTimeline(await requireUser(), id));
