import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { DisposeInput } from "@/lib/schemas";
import { disposeCase } from "@/lib/services/cases";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { outcome, remarks } = await parseBody(req, DisposeInput);
  const updated = await disposeCase(user, id, outcome, remarks);
  return { id: updated.id, status: updated.status };
});
