import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createBridgeCase } from "@/lib/services/suggestions";

/** Grievance-to-Regulation Bridge: open the systemic case with every complaint linked. */
export const POST = route<{ id: string }>(async (_req, { id }) => createBridgeCase(await requireUser(), id));
