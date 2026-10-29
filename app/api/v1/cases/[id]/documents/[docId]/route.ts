import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getDocument } from "@/lib/services/cases";
import { getFile } from "@/lib/storage";

/** Never a public link: Supabase gets a 60-second signed URL, local mode streams the file. */
export const GET = route<{ id: string; docId: string }>(async (_req, { id, docId }) => {
  const doc = await getDocument(await requireUser(), id, docId);
  const file = await getFile(doc.fileKey);
  if ("url" in file) return NextResponse.redirect(file.url);
  return new NextResponse(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}`,
    },
  });
});
