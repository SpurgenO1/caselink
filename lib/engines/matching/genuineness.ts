import type { SettingValue } from "@/lib/schemas";
import type { Fingerprint } from "./fingerprint";
import { overlap } from "./trigram";

// Genuineness check: signals that a complaint should be verified before anyone acts on it.
// It never rejects anything. It flags "Needs verification" with the reasons, and an officer
// clears it after checking (calling the complainant, asking for documents…).

export type OtherComplaint = { caseNo: string; description: string };

/** Compare the words people wrote, not the names and numbers that differ between copies. */
export function comparableText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\d₹]+/g, " ")
    .replace(/[^\p{L}\p{M}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function checkGenuineness(
  c: { description: string; fingerprint: Pick<Fingerprint, "year" | "course" | "amount">; institutionMatched: boolean },
  recent: OtherComplaint[],
  cfg: SettingValue<"genuineness">,
): string[] {
  const reasons: string[] = [];
  const text = c.description.trim();

  if (text.length < cfg.minLength) reasons.push(`Very short complaint (${text.length} characters)`);

  if (cfg.requireDetail && !c.fingerprint.year && !c.fingerprint.course && !c.fingerprint.amount) {
    reasons.push("No specific detail: no course, year or amount mentioned");
  }

  if (!c.institutionMatched) reasons.push("The institution could not be matched to any institution on record");

  const mine = comparableText(text);
  if (mine.length >= 20) {
    const copies = recent
      .map((o) => ({ caseNo: o.caseNo, sim: overlap(mine, comparableText(o.description)) }))
      .filter((o) => o.sim >= cfg.copyPasteSimilarity)
      .sort((a, b) => b.sim - a.sim);
    if (copies.length) {
      const shown = copies.slice(0, 3).map((o) => `${o.caseNo} (${Math.round(o.sim * 100)}%)`).join(", ");
      reasons.push(`Text is almost identical to ${copies.length === 1 ? "another complaint" : `${copies.length} other complaints`}: ${shown}`);
    }
  }
  return reasons;
}
