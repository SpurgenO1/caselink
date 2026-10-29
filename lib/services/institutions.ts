import { prisma } from "@/lib/db";
import { regionScope, type CurrentUser } from "@/lib/auth";

/** Plain text search by name, Permanent ID or district. Phase 2 adds fuzzy matching with reasons. */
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
