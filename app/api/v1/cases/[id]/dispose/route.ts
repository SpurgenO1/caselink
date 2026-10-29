import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { DisposeInput } from "@/lib/schemas";
import { disposeCase } from "@/lib/services/cases";

/** 409 ACTION_CONFLICT when a linked case is open elsewhere; resend with confirmConflict + conflictReason. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  return disposeCase(user, id, await parseBody(req, DisposeInput));
});
