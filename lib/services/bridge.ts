import type { Tx } from "@/lib/db";
import type { SettingValue } from "@/lib/schemas";
import { bridgeConfidence, bridgeReasons, findClusters } from "@/lib/engines/coordination/bridge";
import { logEvent } from "@/lib/engines/audit/log";
import { raiseAlerts } from "@/lib/services/alerts";

/**
 * Raises a BRIDGE suggestion for each new grievance cluster. Runs after a grievance is saved
 * (scoped to its institution and issue), from the seed, and from the SLA check.
 * A cluster already suggested (pending, linked or "not related") is never suggested again.
 */
export async function scanBridge(
  tx: Tx,
  cfg: SettingValue<"detection">,
  at: Date,
  scope?: { institutionId: string; issueType: string },
): Promise<number> {
  if (scope && scope.issueType === "other") return 0;
  const clusters = await findClusters(tx, cfg, at, scope);
  if (!clusters.length) return 0;

  const [source, regulator] = await Promise.all([
    tx.bureau.findUnique({ where: { code: cfg.bridgeSourceBureau } }),
    tx.bureau.findUnique({ where: { code: cfg.regulatoryBureau } }),
  ]);
  if (!source || !regulator) return 0;

  let raised = 0;
  for (const c of clusters) {
    const regulatorOpen = await tx.case.count({
      where: { institutionId: c.institutionId, bureauId: regulator.id, status: { not: "DISPOSED" } },
    });
    if (regulatorOpen > 0) continue;

    const earlier = await tx.suggestion.findMany({ where: { type: "BRIDGE", institutionId: c.institutionId }, select: { reasons: true } });
    const seen = earlier.some((s) => (s.reasons as { issueType?: string }[]).some((r) => r.issueType === c.issueType));
    if (seen) continue;

    const confidence = bridgeConfidence(c.count, cfg.bridgeMinComplaints);
    const s = await tx.suggestion.create({
      data: {
        type: "BRIDGE",
        caseAId: c.latestCaseId,
        institutionId: c.institutionId,
        confidence,
        reasons: bridgeReasons(c, source.name, regulator.name),
      },
    });
    await raiseAlerts(tx, [
      {
        type: "BRIDGE",
        level: "WARNING",
        dedupeKey: `suggestion:${s.id}:${regulator.id}`,
        bureauId: regulator.id,
        caseId: c.latestCaseId,
        message: `Systemic issue: ${c.count} ${source.code} complaints about ${c.issueType} against ${c.institutionName}. Open a ${regulator.code} case?`,
      },
    ]);
    await logEvent(tx, {
      type: "BRIDGE_SUGGESTED",
      caseId: c.latestCaseId,
      institutionId: c.institutionId,
      bureauId: regulator.id,
      remarks: `${c.count} similar complaints about ${c.issueType}: suggested a systemic ${regulator.name} case.`,
      payload: { suggestionId: s.id, caseIds: c.caseIds, issueType: c.issueType },
      at,
    });
    raised++;
  }
  return raised;
}
