// Clues about the institution that a complaint may carry besides the name.
// Read from what the officer typed (name, pincode, district) and the complaint text.

export type Signals = {
  pincodes: string[];
  emailDomains: string[];
  phones: string[];
  /** Lowercased text to look for a candidate's district in. */
  text: string;
  /** District the officer typed, if any. */
  district?: string;
};

export function extractSignals(input: { name: string; pincode?: string; district?: string; text?: string }): Signals {
  const all = [input.name, input.pincode, input.district, input.text].filter(Boolean).join(" ");
  const pincodes = new Set(all.match(/\b[1-9]\d{2}\s?\d{3}\b/g)?.map((p) => p.replace(/\s/g, "")) ?? []);
  const emailDomains = new Set(all.match(/[\w.+-]+@([\w-]+\.[\w.-]+)/g)?.map((e) => e.split("@")[1].toLowerCase()) ?? []);
  const phones = new Set(
    all.match(/(?:\+91[\s-]?)?(?:0\d{2,4}[\s-]?\d{6,8}|[6-9]\d{9})/g)?.map((p) => digitsOnly(p).slice(-10)) ?? [],
  );
  return {
    pincodes: [...pincodes],
    emailDomains: [...emailDomains],
    phones: [...phones],
    text: all.toLowerCase(),
    district: input.district?.trim().toLowerCase() || undefined,
  };
}

export function digitsOnly(s: string) {
  return s.replace(/\D/g, "");
}
