import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "@/lib/schemas/settings";

// matchInstitution against a stubbed database: Postgres finds the candidates (pg_trgm), the
// engine scores them. These pin the scoring, the confidence levels and the reasons shown.

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(async () => 0),
  $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));

const { matchInstitution } = await import("@/lib/engines/matching/match");
const cfg = defaultSettings.matching;

const tit = {
  id: "tit",
  name: "Thamirabarani Institute of Technology",
  permanent_id: "1-9004417301",
  district: "Tirunelveli",
  state: "Tamil Nadu",
  pincode: "627011",
  email_domain: "tit.edu.in",
  phone: "0462-2551234",
  region_code: "SRO",
  alias_sim: null as number | null,
  alias: null as string | null,
};
const row = (over: Partial<typeof tit> & { name_sim: number }) => ({ ...tit, ...over });

beforeEach(() => db.$queryRaw.mockReset());

describe("institution matching", () => {
  it("stops at an exact Permanent ID with confidence 100", async () => {
    db.$queryRaw.mockResolvedValueOnce([row({ name_sim: 1 })]);
    const [m, ...rest] = await matchInstitution({ name: "Some college", text: "AICTE id 1-9004417301" }, cfg);
    expect(rest).toHaveLength(0);
    expect(m).toMatchObject({ confidence: 100, level: "High", reasons: [{ signal: "permanent_id" }] });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("scores the demo spelling High once the district agrees (rehearsal step 3)", async () => {
    db.$queryRaw.mockResolvedValueOnce([row({ name_sim: 0.86 })]);
    const [m] = await matchInstitution({ name: "Tamirabarani Inst of Tech", district: "Tirunelveli" }, cfg);
    // 0.86 x 80 = 68.8, + district 10 = 78.8 -> 79
    expect(m.confidence).toBe(79);
    expect(m.level).toBe("High");
    expect(m.reasons.map((r) => r.detail)).toEqual(["Name similarity 86%", "Same district Tirunelveli"]);
  });

  it("keeps a close spelling Medium on the name alone, and hides weak lookalikes", async () => {
    db.$queryRaw.mockResolvedValueOnce([row({ name_sim: 0.86 }), row({ id: "other", name: "Other Institute of Technology", district: "Salem", name_sim: 0.5 })]);
    const found = await matchInstitution({ name: "Tamirabarani Inst of Tech" }, cfg);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ confidence: 69, level: "Medium" });
  });

  it("adds pincode, email and phone clues from the complaint text, capped at 100", async () => {
    db.$queryRaw.mockResolvedValueOnce([row({ name_sim: 0.9 })]);
    const [m] = await matchInstitution(
      { name: "TIT", text: "Write to principal@tit.edu.in or call 0462 2551234. Address: Palayamkottai, Tirunelveli 627 011." },
      cfg,
    );
    expect(m.reasons.map((r) => r.signal)).toEqual(["name", "pincode", "district", "email", "phone"]);
    expect(m.confidence).toBe(100);
  });

  it("explains a match through a confirmed alias", async () => {
    db.$queryRaw.mockResolvedValueOnce([row({ name_sim: 0.4, alias_sim: 0.95, alias: "TIT Tirunelveli" })]);
    const [m] = await matchInstitution({ name: "TIT Tirunelveli" }, cfg);
    expect(m.reasons[0].detail).toBe("Matches a confirmed spelling “TIT Tirunelveli” (95%)");
    expect(m.level).toBe("High");
  });

  it("orders candidates by confidence and ignores names too short to compare", async () => {
    db.$queryRaw.mockResolvedValueOnce([row({ id: "b", name_sim: 0.7 }), row({ id: "a", name_sim: 0.95 })]);
    const found = await matchInstitution({ name: "Thamirabarani Institute" }, cfg);
    expect(found.map((f) => f.institution.id)).toEqual(["a", "b"]);
    expect(await matchInstitution({ name: "of" }, cfg)).toEqual([]);
  });
});
