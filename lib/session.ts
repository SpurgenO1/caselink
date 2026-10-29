// Session helpers that work in both the Node runtime and middleware (Web Crypto only).
//
// Two auth modes:
//   supabase - NEXT_PUBLIC_SUPABASE_URL is set; Supabase Auth owns the session cookies.
//   local    - no Supabase (laptop dev on local Postgres); a signed cl_session cookie
//              holds the user id and the shared DEMO_PASSWORD is checked on login.

export const SESSION_COOKIE = "cl_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12;

export function authMode(): "supabase" | "local" {
  return process.env.NEXT_PUBLIC_SUPABASE_URL ? "supabase" : "local";
}

function secret(): string {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 16) throw new Error("AUTH_SECRET must be set (16+ characters) in local auth mode");
  return value;
}

function toBase64Url(bytes: ArrayBuffer): string {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toBase64Url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
}

/** Expiry uses real time on purpose: moving the demo clock must not sign everyone out. */
export async function createSessionToken(userId: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const body = `${userId}.${exp}`;
  return `${body}.${await sign(body)}`;
}

export async function readSessionToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const [userId, exp, sig] = token.split(".");
  if (!userId || !exp || !sig) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  const expected = await sign(`${userId}.${exp}`);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 ? userId : null;
}
