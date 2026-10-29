import { describe, expect, it } from "vitest";
import { toCsv, type Report } from "@/lib/services/reports";

describe("report CSV", () => {
  it("escapes commas, quotes and new lines, adds the totals row and a BOM for Excel", () => {
    const report: Report = {
      type: "institution",
      title: "t",
      subtitle: "s",
      generatedAt: "2026-10-29T00:00:00.000Z",
      columns: [{ key: "a", label: "Case ID" }, { key: "b", label: "Outcome" }],
      rows: [{ a: "PGRC/2026/0001", b: 'Refund of ₹45,000 "paid"' }, { a: "RB/2026/0002", b: "line\nbreak" }],
      totals: { a: "All", b: null },
    };
    const csv = toCsv(report);
    expect(csv.startsWith("\uFEFFCase ID,Outcome\r\n")).toBe(true);
    expect(csv).toContain('PGRC/2026/0001,"Refund of ₹45,000 ""paid"""');
    expect(csv).toContain('RB/2026/0002,"line\nbreak"');
    expect(csv.trimEnd().endsWith("All,")).toBe(true);
  });
});
