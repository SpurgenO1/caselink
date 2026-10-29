import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Case documents. Supabase Storage (private bucket, short-lived signed links) when a service-role
// key is set, whatever the auth mode; a folder on disk for laptop dev otherwise.

const BUCKET = "case-documents";
const LOCAL_DIR = path.join(process.cwd(), ".localdb", "uploads");
const SIGNED_LINK_SECONDS = 60;

const inSupabase = () => Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

export async function putFile(key: string, bytes: Buffer, contentType: string) {
  if (inSupabase()) {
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
  if (inSupabase()) {
    const { data, error } = await createSupabaseAdminClient().storage.from(BUCKET).createSignedUrl(key, SIGNED_LINK_SECONDS);
    if (error) throw error;
    return { url: data.signedUrl };
  }
  const target = path.join(LOCAL_DIR, key);
  if (!target.startsWith(LOCAL_DIR)) throw new Error("Bad file key");
  return { bytes: await readFile(target) };
}
