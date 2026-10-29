import { prisma } from "@/lib/db";
import { matchInstitution } from "@/lib/engines/matching/match";
import { getSetting } from "@/lib/services/settings";
import { regionScope, type CurrentUser } from "@/lib/auth";

/** Plain text search by name, Permanent ID or district (institution lists and lookups). */
export async function searchInstitutions(user: CurrentUser, q: string) {
  const text = { contains: q, mode: "insensitive" as const };
  const region = regionScope(user);
  return prisma.institution.findMany({
    where: {
      ...(region ? { regionId: region } : {}),
      OR: [{ name: text }, { permanentId: text }, { district: text }],
    },
    orderBy: { name: "asc" },
    take: 10,
    select: {
      id: true, name: true, permanentId: true, district: true, state: true, pincode: true,
      region: { select: { code: true } },
    },
  });
}

/** Fuzzy "Did you mean…" candidates with confidence and reasons. */
export async function matchForUser(user: CurrentUser, q: { name: string; pincode?: string; district?: string }) {
  return matchInstitution({ ...q, regionId: regionScope(user) }, await getSetting("matching"));
}
