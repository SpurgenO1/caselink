import { describe, expect, it } from "vitest";
import { extractFingerprint } from "@/lib/engines/matching/fingerprint";
import { extractSignals } from "@/lib/engines/matching/signals";
import { similarity } from "@/lib/engines/matching/trigram";
import { defaultSettings } from "@/lib/schemas/settings";

const fp = defaultSettings.fingerprint;

describe("complaint fingerprint", () => {
  it("reads issue, year, course with branch, amount and remedy", () => {
    const r = extractFingerprint(
      "I cancelled my B.Tech CSE admission in August 2026. The college has not refunded Rs 85,000. Please help me get my refund.",
      fp,
      { maxYear: 2026 },
    );
    expect(r).toMatchObject({ issueType: "fee refund", year: 2026, course: "B.Tech CSE", amount: 85000, remedy: "refund" });
  });

  it("handles loose course spellings and the rupee sign", () => {
    const r = extractFingerprint("MBA student. They demand ₹20,000 extra before they release my certificate.", fp);
    expect(r.course).toBe("MBA");
    expect(r.amount).toBe(20000);
    expect(r.issueType).toBe("certificate withheld");
    expect(extractFingerprint("Admitted to BTech ECE last year", fp).course).toBe("B.Tech ECE");
  });

  it("reads Hindi fee complaints", () => {
    const r = extractFingerprint("कॉलेज ने ₹45,000 की फीस अब तक वापस नहीं की है। कृपया शुल्क वापसी के लिए कार्रवाई करें।", fp);
    expect(r.issueType).toBe("fee refund");
    expect(r.amount).toBe(45000);
  });

  it("marks safety complaints urgent and ignores future years", () => {
    const r = extractFingerprint("Ragging in the hostel since 2025. Planned visit in 2031.", fp, { maxYear: 2026 });
    expect(r.issueType).toBe("safety");
    expect(r.urgent).toBe(true);
    expect(r.year).toBe(2025);
  });

  it("falls back to the form's category when no keyword matches", () => {
    expect(extractFingerprint("Please look into this matter.", fp, { category: "Admission" }).issueType).toBe("admission");
    expect(extractFingerprint("Please look into this matter.", fp).issueType).toBe("other");
  });
});

describe("trigram similarity", () => {
  it("behaves like pg_trgm", () => {
    expect(similarity("thamirabarani institute technology", "thamirabarani institute technology")).toBe(1);
    expect(similarity("tamirabarani institute technology", "thamirabarani institute technology")).toBeGreaterThan(0.8);
    expect(similarity("vaigai college engineering", "thamirabarani institute technology")).toBeLessThan(0.2);
  });
});

describe("matching clues", () => {
  it("finds pincodes, email domains and phone numbers in the text", () => {
    const s = extractSignals({
      name: "TIT Tirunelveli",
      text: "Write to principal@titnellai.edu.example or call 0462-2550101. Pin 627 003.",
    });
    expect(s.pincodes).toContain("627003");
    expect(s.emailDomains).toContain("titnellai.edu.example");
    expect(s.phones).toContain("4622550101");
    expect(s.text).toContain("tirunelveli");
  });
});
