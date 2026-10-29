import { prisma } from "@/lib/db";
import { eventHash, GENESIS_HASH } from "./hash";

export type VerifyResult =
  | { ok: true; checked: number }
  | { ok: false; checked: number; brokenAtSeq: number; reason: string };

const PAGE = 1000;

/** Walks the whole chain in order and recomputes every hash. */
export async function verifyChain(): Promise<VerifyResult> {
  let prevHash = GENESIS_HASH;
  let expectedSeq = 1;
  let checked = 0;

  for (;;) {
    const rows = await prisma.caseEvent.findMany({
      where: { seq: { gte: expectedSeq } },
      orderBy: { seq: "asc" },
      take: PAGE,
    });
    if (rows.length === 0) return { ok: true, checked };

    for (const row of rows) {
      if (row.seq !== expectedSeq) {
        return { ok: false, checked, brokenAtSeq: expectedSeq, reason: "An event is missing from the history." };
      }
      if (row.prevHash !== prevHash) {
        return { ok: false, checked, brokenAtSeq: row.seq, reason: "Event does not link to the one before it." };
      }
      const hash = eventHash(prevHash, row);
      if (hash !== row.hash) {
        return { ok: false, checked, brokenAtSeq: row.seq, reason: "Event content was changed after it was recorded." };
      }
      prevHash = row.hash;
      expectedSeq++;
      checked++;
    }
  }
}
