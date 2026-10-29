import { Prisma } from "@prisma/client";
import type { Tx } from "@/lib/db";
import { addDays, daysBetween } from "@/lib/clock";
import type { SettingValue } from "@/lib/schemas";
import type { Reason } from "@/lib/engines/matching/match";

// Grievance-to-Regulation Bridge (blueprint section 5): many similar grievances about one
// institution within the window, and no open regulatory case on it, become one suggested
// systemic case for the regulatory bureau. The officer decides; nothing is created on its own.

export type Cluster = {
  institutionId: string;
  institutionName: string;
  issueType: string;
  caseIds: string[];
  latestCaseId: string;
  count: number;
  spanDays: number;
  courses: string[];
  amounts: number[];
};

type Detection = SettingValue<"detection">;

/** Grievance clusters at or above the threshold, optionally for one institution and issue. */
export async function findClusters(
  db: Tx,
  cfg: Detection,
  at: Date,
  scope?: { institutionId: string; issueType: string },
): Promise<Cluster[]> {
  const since = addDays(at, -cfg.bridgeWindowDays);
  const scoped = scope
    ? Prisma.sql`and c.institution_id = ${scope.institutionId}::uuid and f.issue_type = ${scope.issueType}`
    : Prisma.empty;
  const rows = await db.$queryRaw<
    { institution_id: string; name: string; issue_type: string; ids: string[]; latest: string; first_on: Date; last_on: Date; courses: (string | null)[]; amounts: (number | null)[] }[]
  >`
    select c.institution_id, i.name, f.issue_type,
           array_agg(c.id::text order by c.received_on desc) as ids,
           (array_agg(c.id::text order by c.received_on desc))[1] as latest,
           min(c.received_on) as first_on, max(c.received_on) as last_on,
           array_agg(f.course) as courses, array_agg(f.amount) as amounts
    from cases c
    join case_fingerprints f on f.case_id = c.id
    join bureaus b on b.id = c.bureau_id
    join institutions i on i.id = c.institution_id
    where b.code = ${cfg.bridgeSourceBureau}
      and c.received_on >= ${since}
      and f.issue_type <> 'other'
      ${scoped}
    group by c.institution_id, i.name, f.issue_type
    having count(*) >= ${cfg.bridgeMinComplaints}`;

  return rows.map((r) => ({
    institutionId: r.institution_id,
    institutionName: r.name,
    issueType: r.issue_type,
    caseIds: r.ids,
    latestCaseId: r.latest,
    count: r.ids.length,
    spanDays: daysBetween(r.first_on, r.last_on),
    courses: r.courses.filter((c): c is string => Boolean(c)),
    amounts: r.amounts.filter((a): a is number => a !== null),
  }));
}

/** Confidence grows with the cluster: 75% at the threshold, 100% at twice the threshold. */
export function bridgeConfidence(count: number, min: number) {
  return Math.round(50 + 50 * Math.min(1, count / (2 * min)));
}

export function bridgeReasons(c: Cluster, sourceName: string, regulatorName: string): (Reason & { issueType?: string })[] {
  const reasons: (Reason & { issueType?: string })[] = [
    {
      signal: "cluster",
      issueType: c.issueType,
      detail: `${c.count} complaints to the ${sourceName} about ${c.issueType} within ${c.spanDays + 1} days`,
    },
    { signal: "institution", detail: `All about ${c.institutionName}` },
    { signal: "regulator", detail: `No open ${regulatorName} case on this institution` },
  ];
  if (c.courses.length) {
    const top = mostCommon(c.courses);
    reasons.push({ signal: "course", detail: `Most mention ${top.value} (${top.n} of ${c.count})` });
  }
  if (c.amounts.length >= 2) {
    const total = c.amounts.reduce((a, b) => a + b, 0);
    const fmt = (n: number) => `₹${n.toLocaleString("en-IN")}`;
    reasons.push({
      signal: "amount",
      detail: `Amounts ${fmt(Math.min(...c.amounts))} – ${fmt(Math.max(...c.amounts))}, ${fmt(total)} in total`,
    });
  }
  return reasons;
}

function mostCommon(xs: string[]) {
  const counts = new Map<string, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  const [value, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return { value, n };
}
