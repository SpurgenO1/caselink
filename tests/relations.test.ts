import { describe, expect, it } from "vitest";
import type { Tx } from "@/lib/db";
import { findDoubtfulClosures } from "@/lib/engines/coordination/false-closure";
import { findRelations, type NewCaseFacts } from "@/lib/engines/matching/relations";
import { defaultSettings } from "@/lib/schemas/settings";

// Relationship detection and the False Closure Detector, run against an in-memory stand-in for
// the database calls they make. The filters Postgres applies are mirrored where the rule needs them.

const detection = defaultSettings.detection;
const matching = defaultSettings.matching;
const day = (d: string) => new Date(`${d}T00:00:00.000Z`);

const RB = { id: "rb", code: "RB", name: "Regulation Bureau" };
const PGRC = { id: "pgrc", code: "PGRC", name: "Public Grievance Redressal Cell" };
const institution = { name: "Thamirabarani Institute of Technology", permanentId: "1-9004417301", pincode: "627011" };

type Other = {
  id: string; caseNo: string; status: string; bureauId: string; receivedOn: Date; rawInstitutionName: string;
  fingerprint: { issueType: string; course?: string | null; amount?: number | null } | null;
};
const other = (o: Partial<Other> & { id: string }): Other & { bureau: typeof RB; institution: typeof institution } => {
  const base: Other = {
    caseNo: `X/${o.id}`, status: "UNDER_PROCESS", bureauId: "rb", receivedOn: day("2026-10-10"),
    rawInstitutionName: "Thamirabarani Institute of Technology", fingerprint: { issueType: "fee refund" }, ...o,
  };
  return { ...base, bureau: base.bureauId === "rb" ? RB : PGRC, institution };
};

const fakeDb = (cases: unknown[], decided: { caseAId: string; caseBId: string }[] = []) =>
  ({
    case: { findMany: async () => cases },
    suggestion: { findMany: async () => decided },
  }) as unknown as Tx;

const newCase: NewCaseFacts = {
  id: "new",
  institutionId: "tit",
  bureauId: "pgrc",
  receivedOn: day("2026-10-22"),
  rawInstitutionName: "Tamirabarani Inst of Tech",
  fingerprint: { issueType: "fee refund", year: 2026, course: "B.Tech CSE", amount: 85000, remedy: "refund" },
};

describe("overlap and duplicate detection", () => {
  it("calls an open case in another bureau an overlap, with every reason shown", async () => {
    const [r] = await findRelations(fakeDb([other({ id: "rb1", fingerprint: { issueType: "fee refund", amount: 85000 } })]), newCase, detection, matching);
    expect(r.type).toBe("OVERLAP");
    // same institution 50 + same issue 25 + 12 days apart 15 + same amount 10
    expect(r.confidence).toBe(100);
    expect(r.reasons.map((x) => x.signal)).toEqual(["institution", "spelling", "issue", "time", "detail", "bureau"]);
    expect(r.reasons.find((x) => x.signal === "time")?.detail).toBe("12 days apart");
  });

  it("calls the same issue in the same bureau within 180 days a possible duplicate", async () => {
    const [r] = await findRelations(
      fakeDb([other({ id: "p1", bureauId: "pgrc", status: "DISPOSED", receivedOn: day("2026-06-01") })]),
      newCase, detection, matching,
    );
    expect(r).toMatchObject({ type: "DUPLICATE", confidence: 75 });
  });

  it("ignores closed cases in other bureaus about something else, and old same-bureau cases", async () => {
    const found = await findRelations(
      fakeDb([
        other({ id: "closed", status: "DISPOSED", fingerprint: { issueType: "faculty" } }),
        other({ id: "old", bureauId: "pgrc", status: "DISPOSED", receivedOn: day("2026-03-01") }),
        other({ id: "vague", bureauId: "pgrc", fingerprint: { issueType: "other" } }),
      ]),
      { ...newCase, fingerprint: { ...newCase.fingerprint } },
      detection, matching,
    );
    expect(found).toEqual([]);
  });

  it("never suggests a pair that was already decided, or a case handled another way", async () => {
    const cases = [other({ id: "rb1" }), other({ id: "rb2" }), other({ id: "rb3" })];
    const found = await findRelations(fakeDb(cases, [{ caseAId: "rb1", caseBId: "new" }]), { ...newCase, excludeIds: ["rb2"] }, detection, matching);
    expect(found.map((f) => f.other.id)).toEqual(["rb3"]);
  });

  it("raises at most the configured number of suggestions, strongest first", async () => {
    const cases = Array.from({ length: 8 }, (_, i) =>
      other({ id: `rb${i}`, receivedOn: day(i % 2 ? "2026-10-20" : "2026-07-01") }));
    const found = await findRelations(fakeDb(cases), newCase, detection, matching);
    expect(found).toHaveLength(detection.maxSuggestionsPerCase);
    expect(found.map((f) => f.confidence)).toEqual([...found.map((f) => f.confidence)].sort((a, b) => b - a));
    expect(found[0].confidence).toBeGreaterThan(found.at(-1)!.confidence);
  });
});

describe("False Closure Detector", () => {
  const disposed = (id: string, disposedOn: string) => ({
    id, caseNo: `PGRC/${id}`, bureauId: "pgrc", bureau: { name: PGRC.name }, disposedOn: day(disposedOn),
    outcome: "Institution stated certificates were returned to the student.",
  });

  it("asks only for closures inside the window, and is surest right after the closure", async () => {
    let where: Record<string, unknown> = {};
    const db = { case: { findMany: async (q: { where: Record<string, unknown> }) => ((where = q.where), [disposed("a", "2026-10-29"), disposed("b", "2026-10-14")]) } } as unknown as Tx;
    const found = await findDoubtfulClosures(
      db,
      { id: "new", institutionId: "sah", issueType: "certificate withheld", receivedOn: day("2026-10-29") },
      detection,
      day("2026-10-29"),
    );
    expect(where).toMatchObject({ status: "DISPOSED", disposedOn: { gte: day("2026-09-29") }, fingerprint: { issueType: "certificate withheld" } });
    expect(found.map((f) => f.confidence)).toEqual([100, 80]);
    expect(found[1].reasons.find((r) => r.signal === "time")?.detail).toBe("New complaint 15 days after PGRC/b was disposed");
  });

  it("never treats 'other' complaints as a re-complaint", async () => {
    const db = { case: { findMany: async () => { throw new Error("should not query"); } } } as unknown as Tx;
    expect(await findDoubtfulClosures(db, { id: "n", institutionId: "i", issueType: "other", receivedOn: day("2026-10-29") }, detection, day("2026-10-29"))).toEqual([]);
  });
});
