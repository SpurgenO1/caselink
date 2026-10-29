import { prisma } from "@/lib/db";
import { categories, sources } from "@/lib/schemas";

/** Small reference lists the forms and filters need. */
export async function getLookups() {
  const [bureaus, regions, officers] = await Promise.all([
    prisma.bureau.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.region.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.user.findMany({
      where: { isActive: true, role: { in: ["RB_OFFICER", "PGRC_OFFICER", "CELL_OFFICER", "REGIONAL_OFFICER"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true, bureauId: true, regionId: true },
    }),
  ]);
  return { bureaus, regions, officers, categories, sources };
}
