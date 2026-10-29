import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getGroup } from "@/lib/services/groups";

export const GET = route<{ id: string }>(async (_req, { id }) => getGroup(await requireUser(), id));
