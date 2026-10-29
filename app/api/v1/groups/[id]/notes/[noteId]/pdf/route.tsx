import { renderToBuffer } from "@react-pdf/renderer";
import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getNote } from "@/lib/services/groups";
import { NoteDocument } from "@/lib/pdf/note-document";

export const runtime = "nodejs";

export const GET = route<{ id: string; noteId: string }>(async (_req, { id, noteId }) => {
  const note = await getNote(await requireUser(), id, noteId);
  const pdf = await renderToBuffer(<NoteDocument note={note} />);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="coordination-note-${note.sentAt.toISOString().slice(0, 10)}.pdf"`,
    },
  });
});
