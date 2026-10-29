import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { dismissMyAlert } from "@/lib/services/alerts";

export const POST = route<{ id: string }>(async (_req, { id }) => dismissMyAlert(await requireUser(), id));
