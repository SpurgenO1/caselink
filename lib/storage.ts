import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { authMode } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Case documents. Supabase Storage (private bucket, short-lived signed links) when Supabase is
// configured; a folder on disk for laptop dev in local mode.

const BUCKET = "case-documents";
const LOCAL_DIR = path.join(process.cwd(), ".localdb", "uploads");
const SIGNED_LINK_SECONDS = 60;

export async function putFile(key: string, bytes: Buffer, contentType: string) {
  if (authMode() === "supabase") {
    const { error } = await createSupabaseAdminClient().storage.from(BUCKET).upload(key, bytes, { contentType });
    if (error) throw error;
    return;
  }
  const target = path.join(LOCAL_DIR, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
}

/** Supabase: a signed URL to redirect to. Local: the file bytes to stream back. */
export async function getFile(key: string): Promise<{ url: string } | { bytes: Buffer }> {
  if (authMode() === "supabase") {
    const { data, error } = await createSupabaseAdminClient().storage.from(BUCKET).createSignedUrl(key, SIGNED_LINK_SECONDS);
    if (error) throw error;
    return { url: data.signedUrl };
  }
  const target = path.join(LOCAL_DIR, key);
  if (!target.startsWith(LOCAL_DIR)) throw new Error("Bad file key");
  return { bytes: await readFile(target) };
}
