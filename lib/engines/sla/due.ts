import type { Tx } from "@/lib/db";
import { addDays, toDateOnly } from "@/lib/clock";

const FALLBACK_DUE_DAYS = 30;

/** The SLA rule for a bureau and category; a rule without a category is the bureau's default. */
export async function findSlaRule(db: Tx, bureauId: string, category: string) {
  const rules = await db.slaRule.findMany({ where: { bureauId, OR: [{ category }, { category: null }] } });
  return rules.find((r) => r.category === category) ?? rules.find((r) => r.category === null) ?? null;
}

export async function slaDueDate(db: Tx, bureauId: string, category: string, receivedOn: Date): Promise<Date> {
  const rule = await findSlaRule(db, bureauId, category);
  return addDays(toDateOnly(receivedOn), rule?.dueDays ?? FALLBACK_DUE_DAYS);
}
