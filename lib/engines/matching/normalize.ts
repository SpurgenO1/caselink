import type { SettingValue } from "@/lib/schemas";

type Matching = Pick<SettingValue<"matching">, "abbreviations" | "fillerWords">;

/**
 * "Thamirabarani Inst. of Tech." -> "thamirabarani institute technology"
 * lowercase, & -> and, drop punctuation, expand short forms, drop filler words, collapse spaces.
 */
export function normalizeName(raw: string, cfg: Matching): string {
  const ampersand = cfg.abbreviations["&"] ?? "and";
  const words = raw
    .toLowerCase()
    .replace(/&/g, ` ${ampersand} `)
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ") // \p{M} keeps Devanagari vowel signs
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => cfg.abbreviations[w] ?? w)
    .filter((w) => !cfg.fillerWords.includes(w));
  return words.join(" ");
}
