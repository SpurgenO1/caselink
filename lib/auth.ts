import { cookies } from "next/headers";
import { cache } from "react";
import { prisma, type Tx } from "@/lib/db";
import { errors } from "@/lib/api";
import { authMode, readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CASE_WORKER_ROLES, OFFICER_ROLES, type Role } from "@/lib/schemas";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  bureau: { id: string; code: string; name: string } | null;
  region: { id: string; code: string; name: string } | null;
};

async function sessionUserId(): Promise<string | null> {
  if (authMode() === "supabase") {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user?.id ?? null;
  }
  const store = await cookies();
  return readSessionToken(store.get(SESSION_COOKIE)?.value);
}

/** Loads an active user in the same shape as the signed-in user (used to replay held actions). */
export async function userById(id: string, db: Tx = prisma): Promise<CurrentUser | null> {
  const user = await db.user.findUnique({
    where: { id },
    include: {
      bureau: { select: { id: true, code: true, name: true } },
      region: { select: { id: true, code: true, name: true } },
    },
  });
  if (!user || !user.isActive) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role, bureau: user.bureau, region: user.region };
}

/** The signed-in officer, or null. Cached for the length of one request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const id = await sessionUserId();
  return id ? userById(id) : null;
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw errors.unauthorized();
  return user;
}

export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) throw errors.forbidden();
  return user;
}

// Permission rules from the blueprint's roles table.

export { OFFICER_ROLES, CASE_WORKER_ROLES };

/** Can this user record actions, upload documents or change status on a case? */
export function canWorkOnCase(user: CurrentUser, kase: { bureauId: string; regionId: string | null }): boolean {
  if (OFFICER_ROLES.includes(user.role)) return user.bureau?.id === kase.bureauId;
  if (user.role === "REGIONAL_OFFICER") return Boolean(user.region) && user.region?.id === kase.regionId;
  return false;
}

/** Regional officers see only their region; everyone else sees every bureau. */
export function regionScope(user: CurrentUser): string | null {
  return user.role === "REGIONAL_OFFICER" ? (user.region?.id ?? "none") : null;
}
