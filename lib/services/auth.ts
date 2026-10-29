import { cookies } from "next/headers";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { errors } from "@/lib/api";
import { authMode, createSessionToken, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/schemas";

/** Seeded demo account behind each role card on the login page. */
export const DEMO_ACCOUNTS: Partial<Record<Role, string>> = {
  RB_OFFICER: "rb.officer@caselink.example",
  PGRC_OFFICER: "pgrc.officer@caselink.example",
  REGIONAL_OFFICER: "regional.south@caselink.example",
  SENIOR_MANAGEMENT: "senior@caselink.example",
  ADMIN: "admin@caselink.example",
};

export function demoCardsEnabled() {
  return process.env.DEMO_ROLE_CARDS === "true" && Boolean(process.env.DEMO_PASSWORD);
}

const invalid = () => errors.badRequest("Email or password is wrong.", { password: "Email or password is wrong." });

function samePassword(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function signIn(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) throw invalid();

  if (authMode() === "supabase") {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || data.user?.id !== user.id) {
      if (!error) await supabase.auth.signOut();
      throw invalid();
    }
    return user;
  }

  // Local mode: every seeded account shares DEMO_PASSWORD.
  const demoPassword = process.env.DEMO_PASSWORD;
  if (!demoPassword || !samePassword(password, demoPassword)) throw invalid();
  const store = await cookies();
  store.set(SESSION_COOKIE, await createSessionToken(user.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return user;
}

export async function signInAsRole(role: Role) {
  const email = DEMO_ACCOUNTS[role];
  if (!demoCardsEnabled() || !email) throw errors.forbidden("Demo sign-in is turned off.");
  return signIn(email, process.env.DEMO_PASSWORD!);
}

export async function signOut() {
  if (authMode() === "supabase") {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/** The role cards on the login page: role, plus the demo officer's name and bureau. */
export async function listDemoAccounts() {
  if (!demoCardsEnabled()) return [];
  const entries = Object.entries(DEMO_ACCOUNTS) as [Role, string][];
  const users = await prisma.user.findMany({
    where: { email: { in: entries.map(([, email]) => email) }, isActive: true },
    select: { email: true, name: true, bureau: { select: { code: true, name: true } }, region: { select: { code: true, name: true } } },
  });
  return entries.flatMap(([role, email]) => {
    const u = users.find((x) => x.email === email);
    return u ? [{ role, name: u.name, unit: u.bureau?.name ?? u.region?.name ?? null, code: u.bureau?.code ?? u.region?.code ?? null }] : [];
  });
}
