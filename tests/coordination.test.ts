import { describe, expect, it } from "vitest";
import { bridgeConfidence } from "@/lib/engines/coordination/bridge";
import { defaultLead, groupFlags } from "@/lib/engines/coordination/lead";
import { buildNoteDraft } from "@/lib/engines/coordination/note";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("Lead Bureau Protocol", () => {
  it("proposes the regulatory bureau once it has started action", () => {
    const lead = defaultLead(
      [
        { bureauId: "pgrc", bureauCode: "PGRC", status: "ASSIGNED", receivedOn: d("2026-09-01") },
        { bureauId: "rb", bureauCode: "RB", status: "UNDER_PROCESS", receivedOn: d("2026-10-10") },
      ],
      "RB",
    );
    expect(lead).toBe("rb");
  });

  it("otherwise proposes the bureau with the earliest case", () => {
    const lead = defaultLead(
      [
        { bureauId: "rb", bureauCode: "RB", status: "RECEIVED", receivedOn: d("2026-10-10") },
        { bureauId: "pgrc", bureauCode: "PGRC", status: "ASSIGNED", receivedOn: d("2026-09-01") },
      ],
      "RB",
    );
    expect(lead).toBe("pgrc");
  });

  it("marks observers and clears the flag for the lead", () => {
    expect(groupFlags(["BEYOND_SLA"], "pgrc", "rb").sort()).toEqual(["BEYOND_SLA", "LINKED", "OBSERVER"]);
    expect(groupFlags(["LINKED", "OBSERVER"], "rb", "rb")).toEqual(["LINKED"]);
    expect(groupFlags([], "pgrc", null)).toEqual(["LINKED"]);
  });
});

describe("Grievance-to-Regulation Bridge", () => {
  it("is 75% at the threshold and 100% at twice the threshold", () => {
    expect(bridgeConfidence(10, 10)).toBe(75);
    expect(bridgeConfidence(12, 10)).toBe(80);
    expect(bridgeConfidence(20, 10)).toBe(100);
    expect(bridgeConfidence(40, 10)).toBe(100);
  });
});

describe("coordination note", () => {
  it("fills the fixed template from the group", () => {
    const body = buildNoteDraft({
      date: "29 Oct 2026",
      from: { name: "Regulation Bureau", code: "RB" },
      to: { name: "Public Grievance Redressal Cell", code: "PGRC" },
      institution: { name: "Thamirabarani Institute of Technology", permanentId: "1-9004417301", district: "Tirunelveli", state: "Tamil Nadu" },
      cases: [
        { caseNo: "RB/2026/0018", bureauName: "Regulation Bureau", status: "UNDER_PROCESS", subject: "Faculty shortage" },
        { caseNo: "PGRC/2026/0046", bureauName: "Public Grievance Redressal Cell", status: "ASSIGNED", subject: "No faculty" },
      ],
      reasons: ["Both about faculty"],
      lead: { name: "Regulation Bureau", confirmed: true },
      pendingAcks: [],
      sender: { name: "Meera Raghavan", role: "Regulation Bureau officer" },
    });
    expect(body).toContain("To: Public Grievance Redressal Cell");
    expect(body).toContain("PGRC/2026/0046 · Public Grievance Redressal Cell · Assigned");
    expect(body).toContain("Lead bureau: Regulation Bureau (confirmed by senior management)");
    expect(body).toContain("Please share the current findings on PGRC/2026/0046");
  });
});
