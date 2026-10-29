import { describe, expect, it } from "vitest";
import { normalizeName } from "@/lib/engines/matching/normalize";
import { defaultSettings } from "@/lib/schemas/settings";

const cfg = defaultSettings.matching;

describe("normalizeName", () => {
  it("expands short forms and drops punctuation and filler words", () => {
    expect(normalizeName("Thamirabarani Inst. of Tech.", cfg)).toBe("thamirabarani institute technology");
    expect(normalizeName("Thamirabarani Institute of Technology", cfg)).toBe("thamirabarani institute technology");
  });

  it("turns & into and and collapses spaces", () => {
    expect(normalizeName("  The Vaigai   Engg & Tech  College ", cfg)).toBe("vaigai engineering and technology college");
  });

  it("keeps non-Latin text", () => {
    expect(normalizeName("यमुना विहार कॉलेज", cfg)).toContain("यमुना");
  });
});
