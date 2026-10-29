import { describe, expect, it } from "vitest";
import { canonicalJson, eventHash, GENESIS_HASH, type HashedFields } from "@/lib/engines/audit/hash";

const event: HashedFields = {
  seq: 1,
  caseId: "c1",
  institutionId: "i1",
  actorId: "u1",
  bureauId: "b1",
  type: "CREATED",
  fromStatus: null,
  toStatus: "RECEIVED",
  remarks: "Case registered.",
  payload: { b: 2, a: 1 },
  at: new Date("2026-10-01T05:00:00.000Z"),
};

describe("audit hash chain", () => {
  it("ignores key order, like Postgres jsonb", () => {
    expect(canonicalJson({ b: 2, a: { d: 1, c: 2 } })).toBe(canonicalJson({ a: { c: 2, d: 1 }, b: 2 }));
  });

  it("ignores extra row columns such as id and hash", () => {
    const row = { ...event, id: "x", hash: "y", prevHash: GENESIS_HASH, createdAt: new Date() };
    expect(eventHash(GENESIS_HASH, row)).toBe(eventHash(GENESIS_HASH, event));
  });

  it("changes when content or the previous hash changes", () => {
    const h = eventHash(GENESIS_HASH, event);
    expect(eventHash(GENESIS_HASH, { ...event, remarks: "edited" })).not.toBe(h);
    expect(eventHash("f".repeat(64), event)).not.toBe(h);
  });
});
