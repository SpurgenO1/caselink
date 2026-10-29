import { createHash, randomUUID } from "node:crypto";
import { errors, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { addDocument } from "@/lib/services/cases";
import { putFile } from "@/lib/storage";

const MAX_BYTES = 10 * 1024 * 1024;

export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) throw errors.badRequest("Choose a file to upload.", { file: "Choose a file" });
  if (file.size > MAX_BYTES) throw errors.badRequest("Files can be up to 10 MB.", { file: "Too large (max 10 MB)" });

  const bytes = Buffer.from(await file.arrayBuffer());
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-120);
  const fileKey = `cases/${id}/${randomUUID()}-${safeName}`;
  await putFile(fileKey, bytes, file.type || "application/octet-stream");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const doc = await addDocument(user, id, { name: file.name, fileKey, sha256 });
  return { id: doc.id, name: doc.name, sha256 };
});
