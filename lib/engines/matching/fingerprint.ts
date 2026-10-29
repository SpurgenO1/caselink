import type { SettingValue } from "@/lib/schemas";

// Rule-based complaint fingerprint (blueprint section 2). Every keyword list comes from
// settings.fingerprint, so admins tune it without code. The officer can correct the result.

export type Fingerprint = {
  issueType: string;
  year: number | null;
  course: string | null;
  amount: number | null;
  remedy: string | null;
};

export type FingerprintResult = Fingerprint & { urgent: boolean };

/** Maps the form's category to an issue type when the text has no keyword. */
export function issueFromCategory(category: string | undefined, cfg: SettingValue<"fingerprint">): string {
  const key = category?.toLowerCase();
  return key && key in cfg.issueKeywords ? key : "other";
}

export function extractFingerprint(
  text: string,
  cfg: SettingValue<"fingerprint">,
  opts: { category?: string; maxYear?: number } = {},
): FingerprintResult {
  const lower = ` ${text.toLowerCase()} `;

  // Issue type: the type with the most keyword hits. Ties go to an urgent issue (a ragging
  // complaint that mentions the hostel is about safety), then to the form's category.
  const fromCategory = issueFromCategory(opts.category, cfg);
  const rank = (issue: string) => (cfg.urgentIssues.includes(issue) ? 2 : issue === fromCategory ? 1 : 0);
  let issueType = "other";
  let best = 0;
  for (const [issue, words] of Object.entries(cfg.issueKeywords)) {
    const hits = words.filter((w) => lower.includes(w.toLowerCase())).length;
    if (hits > best || (hits === best && hits > 0 && rank(issue) > rank(issueType))) {
      best = hits;
      issueType = issue;
    }
  }
  if (best === 0) issueType = fromCategory;

  // Year: the latest 20xx that is not in the future.
  const years = (text.match(/\b20\d{2}\b/g) ?? []).map(Number).filter((y) => !opts.maxYear || y <= opts.maxYear);
  const year = years.length ? Math.max(...years) : null;

  return {
    issueType,
    year,
    course: findCourse(text, cfg),
    amount: findAmount(text),
    remedy: findRemedy(lower, cfg),
    urgent: cfg.urgentIssues.includes(issueType),
  };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function findCourse(text: string, cfg: SettingValue<"fingerprint">): string | null {
  for (const course of cfg.courses) {
    // "B.Tech" also matches "BTech", "B Tech" and "B. Tech".
    const letters = course.replace(/\./g, "").split("");
    const loose = letters.map(escape).join("[.\\s]*");
    const m = new RegExp(`(?<![A-Za-z])${loose}(?![A-Za-z])`, "i").exec(text);
    if (!m) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 30);
    const branch = cfg.branches.find((b) => new RegExp(`(?<![A-Za-z])${escape(b)}(?![A-Za-z])`, "i").test(after));
    return branch ? `${course} ${branch}` : course;
  }
  return null;
}

function findAmount(text: string): number | null {
  const m =
    /(?:₹|\brs\.?|\binr)\s*([\d,]+(?:\.\d+)?)/i.exec(text) ?? /([\d,]+(?:\.\d+)?)\s*(?:rupees|\/-)/i.exec(text);
  if (!m) return null;
  const n = Math.round(Number(m[1].replace(/,/g, "")));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function findRemedy(lower: string, cfg: SettingValue<"fingerprint">): string | null {
  for (const [remedy, words] of Object.entries(cfg.remedyKeywords)) {
    if (words.some((w) => lower.includes(w.toLowerCase()))) return remedy;
  }
  return null;
}
