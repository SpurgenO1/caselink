import type { Tx } from "@/lib/db";
import { addDays, daysBetween, toDateOnly } from "@/lib/clock";
import type { SettingValue } from "@/lib/schemas";
import type { Reason } from "@/lib/engines/matching/match";

// False Closure Detector (blueprint section 6): a new complaint with the same institution and
// issue as a case disposed in the last N days makes that closure doubtful. Its bureau reviews it.

export type DoubtfulClosure = {
  id: string;
  caseNo: string;
  bureauId: string;
  bureauName: string;
  confidence: number;
  reasons: Reason[];
};

export async function findDoubtfulClosures(
  db: Tx,
  c: { id: string; institutionId: string; issueType: string; receivedOn: Date },
  cfg: SettingValue<"detection">,
  at: Date,
): Promise<DoubtfulClosure[]> {
  if (c.issueType === "other") return [];
  const since = toDateOnly(addDays(at, -cfg.falseClosureDays));
  const closed = await db.case.findMany({
    where: {
      id: { not: c.id },
      institutionId: c.institutionId,
      status: "DISPOSED",
      disposedOn: { gte: since },
      fingerprint: { issueType: c.issueType },
    },
    include: { bureau: { select: { name: true } } },
  });

  return closed.map((d) => {
    const after = daysBetween(d.disposedOn!, c.receivedOn);
    return {
      id: d.id,
      caseNo: d.caseNo,
      bureauId: d.bureauId,
      bureauName: d.bureau.name,
      // Sooner after the closure = more doubtful.
      confidence: Math.max(50, Math.min(100, 100 - Math.round((Math.max(0, after) / cfg.falseClosureDays) * 40))),
      reasons: [
        { signal: "institution", detail: "Same institution" },
        { signal: "issue", detail: `Both about ${c.issueType}` },
        { signal: "time", detail: `New complaint ${Math.max(0, after)} day${after === 1 ? "" : "s"} after ${d.caseNo} was disposed` },
        { signal: "outcome", detail: `Recorded outcome: “${d.outcome ?? "none"}”` },
      ],
    };
  });
}
