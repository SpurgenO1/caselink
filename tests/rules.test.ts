import { describe, expect, it } from "vitest";
import { addDays, daysBetween, toDateOnly } from "@/lib/clock";
import { computeNextAction } from "@/lib/engines/sla/next-action";
import { DisposeInput, TransferInput } from "@/lib/schemas/cases";
import { statusBucket } from "@/lib/schemas/enums";
import { defaultSettings, settingSchemas, type SettingKey } from "@/lib/schemas/settings";

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const cfg = defaultSettings.detection;
const base = { flags: [], slaDueOn: day("2026-11-20"), lastActionAt: day("2026-10-20"), bureauName: "Regulation Bureau", assigneeName: "Meera Raghavan" };

describe("demo clock arithmetic", () => {
  it("counts calendar days, whatever the time of day", () => {
    expect(daysBetween(new Date("2026-10-28T23:59:00Z"), new Date("2026-10-29T00:01:00Z"))).toBe(1);
    expect(daysBetween(new Date("2026-10-29T00:01:00Z"), new Date("2026-10-29T23:59:00Z"))).toBe(0);
    expect(daysBetween(day("2026-10-29"), day("2026-10-22"))).toBe(-7);
  });

  it("moves whole days across month ends and keeps date-only values at midnight UTC", () => {
    expect(addDays(day("2026-10-30"), 7).toISOString()).toBe("2026-11-06T00:00:00.000Z");
    expect(toDateOnly(new Date("2026-10-29T18:42:37Z")).toISOString()).toBe("2026-10-29T00:00:00.000Z");
  });
});

describe("dashboard buckets", () => {
  it("counts each status where the blueprint says", () => {
    expect(statusBucket).toEqual({
      RECEIVED: "pending", ASSIGNED: "pending",
      UNDER_PROCESS: "underProcess", AWAITING_REPLY: "underProcess", REOPENED: "underProcess",
      TRANSFERRED: "transferred", DISPOSED: "disposed",
    });
  });
});

describe("settings defaults", () => {
  it("pass their own validation, so a fresh seed saves cleanly", () => {
    for (const key of Object.keys(settingSchemas) as SettingKey[]) {
      expect(() => settingSchemas[key].parse(defaultSettings[key]), key).not.toThrow();
    }
  });

  it("keep the blueprint's demo numbers", () => {
    expect(defaultSettings.matching).toMatchObject({ trgmThreshold: 0.35, candidateLimit: 5, confidence: { high: 75, medium: 50 } });
    expect(defaultSettings.matching.weights).toMatchObject({ pincode: 20, district: 10, emailDomain: 10, phone: 10 });
    expect(cfg).toMatchObject({
      duplicateWindowDays: 180, bridgeMinComplaints: 10, bridgeWindowDays: 60, falseClosureDays: 30,
      orphanDays: 3, pingPongTransfers: 3, staleAssignedDays: 3,
    });
  });
});

describe("next action, remaining rules", () => {
  it("sends an observer's held action to the lead bureau before anything else", () => {
    const n = computeNextAction(
      { ...base, status: "UNDER_PROCESS", slaDueOn: day("2026-10-01"), pendingAck: { leadBureauName: "Regulation Bureau" } },
      day("2026-10-29"), cfg,
    );
    expect(n).toMatchObject({ who: "Regulation Bureau", action: "Acknowledge or discuss" });
  });

  it("asks the disposing bureau to review a doubtful closure, and is quiet for a clean one", () => {
    const doubtful = computeNextAction({ ...base, status: "DISPOSED", flags: ["DOUBTFUL_CLOSURE"] }, day("2026-10-29"), cfg);
    expect(doubtful).toMatchObject({ who: "Regulation Bureau", action: expect.stringContaining("Review closure") });
    expect(computeNextAction({ ...base, status: "DISPOSED" }, day("2026-10-29"), cfg)).toMatchObject({ action: "No action needed", tone: "done" });
  });

  it("waits for the institution inside the reply window", () => {
    const n = computeNextAction({ ...base, status: "AWAITING_REPLY", lastActionAt: day("2026-10-25") }, day("2026-10-29"), cfg);
    expect(n).toMatchObject({ who: "Institution", tone: "normal", action: expect.stringContaining("Wait for reply") });
  });

  it("names the bureau when nobody is assigned, and counts the days left", () => {
    expect(computeNextAction({ ...base, status: "RECEIVED", assigneeName: null }, day("2026-10-29"), cfg))
      .toMatchObject({ who: "Regulation Bureau", action: "Assign an officer" });
    expect(computeNextAction({ ...base, status: "UNDER_PROCESS" }, day("2026-11-17"), cfg).reason).toContain("3 days left");
  });

  it("does not call a fresh transfer an orphan", () => {
    const n = computeNextAction(
      { ...base, status: "TRANSFERRED", pendingTransfer: { sentAt: day("2026-10-28"), toBureauName: "Public Grievance Redressal Cell" } },
      day("2026-10-29"), cfg,
    );
    expect(n).toMatchObject({ action: "Accept the case", tone: "normal" });
  });
});

describe("form validation", () => {
  const ok = { outcome: "Institution refunded the full fee.", outcomeType: "UPHELD" };

  it("requires a real outcome on disposal and records 'Other' when no result type is given", () => {
    expect(DisposeInput.safeParse({ ...ok, outcome: "done" }).success).toBe(false);
    expect(DisposeInput.parse({ outcome: ok.outcome }).outcomeType).toBe("OTHER");
    expect(DisposeInput.safeParse({ ...ok, outcomeType: "MAYBE" }).success).toBe(false);
  });

  it("requires a reason for transfers and for going ahead despite a conflict", () => {
    expect(TransferInput.safeParse({ toBureauId: "not-a-uuid", reason: "Belongs to RB" }).success).toBe(false);
    expect(TransferInput.safeParse({ toBureauId: crypto.randomUUID(), reason: "short" }).success).toBe(false);
    expect(DisposeInput.safeParse({ ...ok, confirmConflict: true, conflictReason: "because" }).success).toBe(false);
    expect(DisposeInput.safeParse({ ...ok, confirmConflict: true, conflictReason: "Student grievance resolved; RB inquiry continues." }).success).toBe(true);
  });
});
