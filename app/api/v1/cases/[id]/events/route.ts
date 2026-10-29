import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getCaseEvents } from "@/lib/services/cases";

export const GET = route<{ id: string }>(async (_req, { id }) => getCaseEvents(await requireUser(), id));
