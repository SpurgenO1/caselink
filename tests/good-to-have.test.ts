import { describe, expect, it } from "vitest";
import { findContradictions } from "@/lib/engines/coordination/contradiction";
import { computeResponsiveness } from "@/lib/engines/coordination/responsiveness";
import { checkGenuineness } from "@/lib/engines/matching/genuineness";
import { computePriority, inPeriod } from "@/lib/engines/sla/priority";
import { defaultSettings } from "@/lib/schemas/settings";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const member = (id: string, bureauId: string, outcomeType: string | null) => ({ id, caseNo: id, bureauId, bureauName: bureauId, outcomeType });

describe("contradiction check", () => {
  it("flags opposite outcomes on linked cases", () => {
    const found = findContradictions([member("PGRC/1", "PGRC", "UPHELD"), member("RB/1", "RB", "NOT_SUBSTANTIATED")]);
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain("complaint upheld");
    expect(found[0].detail).toContain("not substantiated");
  });

  it("ignores agreeing, neutral or missing outcomes", () => {
    expect(findContradictions([member("a", "X", "UPHELD"), member("b", "Y", "PARTLY_UPHELD")])).toHaveLength(0);
    expect(findContradictions([member("a", "X", "UPHELD"), member("b", "Y", "WITHDRAWN")])).toHaveLength(0);
    expect(findContradictions([member("a", "X", "UPHELD"), member("b", "Y", null)])).toHaveLength(0);
  });
});

describe("calendar-aware priority", () => {
  const cfg = defaultSettings.priority;
  const urgent = defaultSettings.fingerprint.urgentIssues;
  const base = { status: "UNDER_PROCESS", flags: [] as string[], slaDueOn: d("2026-12-31") };

  it("handles periods that wrap the year end", () => {
    expect(inPeriod("12-20", { from: "11-15", to: "01-15" })).toBe(true);
    expect(inPeriod("01-10", { from: "11-15", to: "01-15" })).toBe(true);
    expect(inPeriod("02-01", { from: "11-15", to: "01-15" })).toBe(false);
  });

  it("raises a fee refund in admission season and explains why", () => {
    const july = computePriority({ ...base, issueType: "fee refund" }, d("2026-07-10"), "07-10", cfg, urgent)!;
    const feb = computePriority({ ...base, issueType: "fee refund" }, d("2026-02-10"), "02-10", cfg, urgent)!;
    expect(july.score).toBeGreaterThan(feb.score);
    expect(july.reasons.join()).toContain("Admission season");
  });

  it("makes a late safety complaint High", () => {
    const p = computePriority({ ...base, issueType: "safety", slaDueOn: d("2026-10-20") }, d("2026-10-29"), "10-29", cfg, urgent)!;
    expect(p.level).toBe("High");
    expect(p.reasons).toEqual(expect.arrayContaining(["Safety complaint", "Late by 9 days"]));
  });

  it("gives disposed cases no priority", () => {
    expect(computePriority({ ...base, status: "DISPOSED", issueType: "safety" }, d("2026-10-29"), "10-29", cfg, urgent)).toBeNull();
  });
});

describe("responsiveness index", () => {
  const ev = (caseId: string, type: string, at: string) => ({ caseId, type, fromStatus: null, toStatus: null, at: d(at) });

  it("rewards institutions that answer quickly", () => {
    const fast = computeResponsiveness(
      [ev("a", "NOTICE_SENT", "2026-09-01"), ev("a", "REPLY_RECEIVED", "2026-09-03"), ev("b", "NOTICE_SENT", "2026-09-10"), ev("b", "REPLY_RECEIVED", "2026-09-11")],
      d("2026-10-29"),
      15,
    );
    expect(fast).toMatchObject({ notices: 2, answered: 2, overdue: 0, label: "Good" });
  });

  it("counts unanswered notices past the reply window as overdue", () => {
    const poor = computeResponsiveness([ev("a", "NOTICE_SENT", "2026-08-01"), ev("b", "NOTICE_SENT", "2026-08-05")], d("2026-10-29"), 15);
    expect(poor).toMatchObject({ answered: 0, overdue: 2, label: "Poor" });
  });

  it("says when there is not enough to judge", () => {
    expect(computeResponsiveness([ev("a", "NOTICE_SENT", "2026-10-25")], d("2026-10-29"), 15).label).toBe("Not enough data");
  });
});

describe("genuineness check", () => {
  const cfg = defaultSettings.genuineness;
  const detail = { year: 2026, course: "B.Tech", amount: 45000 };

  it("passes an ordinary detailed complaint", () => {
    expect(
      checkGenuineness(
        { description: "I withdrew from B.Tech in August 2026 and the college has not refunded Rs 45,000 despite three reminders.", fingerprint: detail, institutionMatched: true },
        [],
        cfg,
      ),
    ).toEqual([]);
  });

  it("flags copy-paste complaints even when names and amounts differ", () => {
    const text = "S. Karthik: The college has not refunded my fee after I withdrew before the cut-off date. Please help me get my money back.";
    const copy = "R. Divya: The college has not refunded my fee after I withdrew before the cut-off date. Please help me get my money back.";
    const reasons = checkGenuineness({ description: text, fingerprint: detail, institutionMatched: true }, [{ caseNo: "PGRC/2026/0001", description: copy }], cfg);
    expect(reasons.join()).toContain("almost identical");
  });

  it("flags vague and unmatched complaints, with reasons", () => {
    const reasons = checkGenuineness({ description: "Bad college. Do something.", fingerprint: { year: null, course: null, amount: null }, institutionMatched: false }, [], cfg);
    expect(reasons).toHaveLength(3);
  });
});
