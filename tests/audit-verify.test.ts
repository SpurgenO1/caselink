import { beforeEach, describe, expect, it, vi } from "vitest";
import { eventHash, GENESIS_HASH } from "@/lib/engines/audit/hash";

// Audit verify walks the stored chain and recomputes every hash. Any edit, gap or re-link in
// case_events must be caught and pointed at the right event.

let rows: Record<string, unknown>[] = [];
vi.mock("@/lib/db", () => ({
  prisma: {
    caseEvent: {
      findMany: async ({ where, take }: { where: { seq: { gte: number } }; take: number }) =>
        rows.filter((r) => (r.seq as number) >= where.seq.gte).slice(0, take),
    },
  },
}));

const { verifyChain } = await import("@/lib/engines/audit/verify");

function chain(n: number) {
  const out: Record<string, unknown>[] = [];
  let prevHash = GENESIS_HASH;
  for (let seq = 1; seq <= n; seq++) {
    const e = {
      seq, caseId: "c1", institutionId: "i1", actorId: "u1", bureauId: "b1", type: "NOTE",
      fromStatus: null, toStatus: null, remarks: `Remark ${seq}`, payload: { n: seq },
      at: new Date(Date.UTC(2026, 9, seq)),
    };
    const hash = eventHash(prevHash, e);
    out.push({ ...e, prevHash, hash });
    prevHash = hash;
  }
  return out;
}

beforeEach(() => {
  rows = chain(5);
});

describe("audit verify", () => {
  it("passes an untouched chain", async () => {
    expect(await verifyChain()).toEqual({ ok: true, checked: 5 });
  });

  it("catches an edited remark and names the event", async () => {
    rows[2].remarks = "Quietly changed";
    expect(await verifyChain()).toMatchObject({ ok: false, checked: 2, brokenAtSeq: 3, reason: expect.stringContaining("changed") });
  });

  it("catches a deleted event", async () => {
    rows.splice(1, 1);
    expect(await verifyChain()).toMatchObject({ ok: false, brokenAtSeq: 2, reason: expect.stringContaining("missing") });
  });

  it("catches an event rewritten with a fresh hash that no longer links", async () => {
    const forged: Record<string, unknown> = { ...rows[3], remarks: "Forged" };
    forged.hash = eventHash(GENESIS_HASH, forged as never);
    forged.prevHash = GENESIS_HASH;
    rows[3] = forged;
    expect(await verifyChain()).toMatchObject({ ok: false, brokenAtSeq: 4, reason: expect.stringContaining("link") });
  });
});
