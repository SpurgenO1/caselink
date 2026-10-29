import { describe, expect, it } from "vitest";
import { nextStatus } from "@/lib/schemas/lifecycle";
import { computeNextAction } from "@/lib/engines/sla/next-action";
import { defaultSettings } from "@/lib/schemas/settings";

const cfg = defaultSettings.detection;
const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const base = { flags: [], slaDueOn: day("2026-11-20"), lastActionAt: day("2026-10-20"), bureauName: "Public Grievance Redressal Cell", assigneeName: "Farhan Siddiqui" };

describe("case lifecycle", () => {
  it("follows the blueprint's transitions", () => {
    expect(nextStatus("ASSIGN", "RECEIVED")).toBe("ASSIGNED");
    expect(nextStatus("START", "ASSIGNED")).toBe("UNDER_PROCESS");
    expect(nextStatus("NOTICE_SENT", "UNDER_PROCESS")).toBe("AWAITING_REPLY");
    expect(nextStatus("TRANSFER", "AWAITING_REPLY")).toBe("TRANSFERRED");
    expect(nextStatus("ACCEPT", "TRANSFERRED")).toBe("ASSIGNED");
    expect(nextStatus("REOPEN", "DISPOSED")).toBe("REOPENED");
  });

  it("refuses moves that skip steps or touch closed cases", () => {
    expect(nextStatus("DISPOSE", "RECEIVED")).toBeNull();
    expect(nextStatus("NOTICE_SENT", "ASSIGNED")).toBeNull();
    expect(nextStatus("TRANSFER", "DISPOSED")).toBeNull();
    expect(nextStatus("TRANSFER", "TRANSFERRED")).toBeNull();
  });
});

describe("next action", () => {
  it("asks the receiving bureau to accept a stale transfer", () => {
    const n = computeNextAction(
      { ...base, status: "TRANSFERRED", pendingTransfer: { sentAt: day("2026-10-25"), toBureauName: "Regulation Bureau" } },
      day("2026-10-29"),
      cfg,
    );
    expect(n).toMatchObject({ who: "Regulation Bureau", action: "Accept the case", tone: "danger" });
  });

  it("asks for a reminder when the institution is late to reply", () => {
    const n = computeNextAction({ ...base, status: "AWAITING_REPLY", lastActionAt: day("2026-10-01") }, day("2026-10-29"), cfg);
    expect(n).toMatchObject({ who: "Institution", action: "Send reminder notice" });
  });

  it("flags a case past its SLA date", () => {
    const n = computeNextAction({ ...base, status: "UNDER_PROCESS", slaDueOn: day("2026-10-20") }, day("2026-10-29"), cfg);
    expect(n).toMatchObject({ action: "Record action or escalate", tone: "danger", who: "Farhan Siddiqui" });
  });

  it("nudges an assigned case with no action for 3 days", () => {
    const n = computeNextAction({ ...base, status: "ASSIGNED", lastActionAt: day("2026-10-25") }, day("2026-10-29"), cfg);
    expect(n).toMatchObject({ action: "Start review", tone: "warning" });
  });
});
