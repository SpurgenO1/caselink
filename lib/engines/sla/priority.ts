import { daysBetween } from "@/lib/clock";
import type { CalendarPeriod, SettingValue } from "@/lib/schemas";

// Calendar-aware priority. A score from visible reasons (never a black box): urgent issue,
// days late, due soon, linked across bureaus, and the academic calendar, e.g. a fee refund in
// admission season matters more than the same refund in February. Every weight is in settings.

export type Priority = { score: number; level: "High" | "Medium" | "Normal"; reasons: string[] };

/** Is the MM-DD day inside the period? Periods may wrap the year end. */
export function inPeriod(monthDay: string, p: Pick<CalendarPeriod, "from" | "to">): boolean {
  return p.from <= p.to ? monthDay >= p.from && monthDay <= p.to : monthDay >= p.from || monthDay <= p.to;
}

export function computePriority(
  c: { status: string; issueType: string | null; slaDueOn: Date | null; flags: string[] },
  today: Date,
  /** Today's month and day in India time, "MM-DD". */
  monthDay: string,
  cfg: SettingValue<"priority">,
  urgentIssues: string[],
): Priority | null {
  if (c.status === "DISPOSED") return null;
  let score = 0;
  const reasons: string[] = [];

  if (c.issueType && urgentIssues.includes(c.issueType)) {
    score += cfg.urgentIssue;
    reasons.push(`${c.issueType[0].toUpperCase()}${c.issueType.slice(1)} complaint`);
  }
  if (c.slaDueOn) {
    const left = daysBetween(today, c.slaDueOn);
    if (left < 0) {
      score += Math.min(cfg.maxLate, -left * cfg.perDayLate);
      reasons.push(`Late by ${-left} day${left === -1 ? "" : "s"}`);
    } else if (left <= cfg.dueSoonDays) {
      score += cfg.dueSoon;
      reasons.push(left === 0 ? "Due today" : `Due in ${left} day${left === 1 ? "" : "s"}`);
    }
  }
  for (const p of cfg.calendar) {
    if (c.issueType && p.issues.includes(c.issueType) && inPeriod(monthDay, p)) {
      score += p.boost;
      reasons.push(p.reason);
    }
  }
  if (c.flags.includes("LINKED")) {
    score += cfg.linked;
    reasons.push("Linked with cases in other bureaus");
  }

  return { score, level: score >= cfg.high ? "High" : score >= cfg.medium ? "Medium" : "Normal", reasons };
}
