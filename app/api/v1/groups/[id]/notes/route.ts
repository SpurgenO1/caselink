import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { SendNoteInput } from "@/lib/schemas";
import { sendNote } from "@/lib/services/groups";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { toBureauId, body } = await parseBody(req, SendNoteInput);
  const note = await sendNote(user, id, toBureauId, body);
  return { id: note.id };
});
