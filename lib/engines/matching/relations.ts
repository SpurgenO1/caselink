import type { SuggestionType } from "@prisma/client";
import type { Tx } from "@/lib/db";
import { addDays, daysBetween } from "@/lib/clock";
import type { SettingValue } from "@/lib/schemas";
import type { Fingerprint } from "./fingerprint";
import type { Reason } from "./match";
import { normalizeName } from "./normalize";
import { similarity } from "./trigram";

// Relationship detection on save (blueprint section 3):
//   Overlap   - same institution + an open case in another bureau
//   Duplicate - same institution + same issue type, received within the window
// Pairs already decided ("Not related" or linked) are never suggested again.

export type Relation = {
  type: Extract<SuggestionType, "DUPLICATE" | "OVERLAP">;
  other: { id: string; caseNo: string; status: string; bureau: { id: string; code: string; name: string } };
  confidence: number;
  reasons: Reason[];
};

export type NewCaseFacts = {
  id?: string;
  institutionId: string;
  bureauId: string;
  receivedOn: Date;
  rawInstitutionName: string;
  fingerprint: Fingerprint;
  /** Cases already handled another way (e.g. flagged as a doubtful closure). */
  excludeIds?: string[];
};

const ISSUE_LABEL = (issue: string) => (issue === "other" ? "other issues" : issue);

export async function findRelations(
  db: Tx,
  c: NewCaseFacts,
  detection: SettingValue<"detection">,
  matching: SettingValue<"matching">,
): Promise<Relation[]> {
  const windowStart = addDays(c.receivedOn, -detection.duplicateWindowDays);
  const windowEnd = addDays(c.receivedOn, detection.duplicateWindowDays);

  const candidates = await db.case.findMany({
    where: {
      institutionId: c.institutionId,
      ...(c.id ? { id: { not: c.id } } : {}),
      OR: [{ status: { not: "DISPOSED" } }, { receivedOn: { gte: windowStart, lte: windowEnd } }],
    },
    include: {
      fingerprint: true,
      bureau: { select: { id: true, code: true, name: true } },
      institution: { select: { name: true, permanentId: true, pincode: true } },
    },
    orderBy: { receivedOn: "desc" },
    take: 200,
  });

  const decided = c.id
    ? await db.suggestion.findMany({
        where: { OR: [{ caseAId: c.id }, { caseBId: c.id }] },
        select: { caseAId: true, caseBId: true },
      })
    : [];
  const alreadyPaired = new Set(decided.flatMap((s) => [s.caseAId, s.caseBId]));

  const w = detection.relationWeights;
  const relations: Relation[] = [];

  for (const other of candidates) {
    if (alreadyPaired.has(other.id) || c.excludeIds?.includes(other.id)) continue;
    const fp = other.fingerprint;
    const otherBureau = other.bureauId !== c.bureauId;
    const open = other.status !== "DISPOSED";
    const sameIssue = Boolean(fp && fp.issueType === c.fingerprint.issueType && fp.issueType !== "other");
    const apart = Math.abs(daysBetween(other.receivedOn, c.receivedOn));

    let type: Relation["type"] | null = null;
    if (otherBureau && open) type = "OVERLAP";
    else if (sameIssue && apart <= detection.duplicateWindowDays) type = "DUPLICATE";
    if (!type) continue;

    const reasons: Reason[] = [];
    let points = w.sameInstitution;
    const inst = other.institution!;
    reasons.push({
      signal: "institution",
      detail: `Same institution: ${inst.name} (${inst.permanentId}${inst.pincode ? `, pincode ${inst.pincode}` : ""})`,
    });

    const a = normalizeName(c.rawInstitutionName, matching);
    const b = normalizeName(other.rawInstitutionName, matching);
    if (a !== b) {
      reasons.push({
        signal: "spelling",
        detail: `Written differently: “${other.rawInstitutionName}” vs “${c.rawInstitutionName}” (${Math.round(similarity(a, b) * 100)}% similar)`,
      });
    }
    if (sameIssue) {
      points += w.sameIssue;
      reasons.push({ signal: "issue", detail: `Both about ${ISSUE_LABEL(c.fingerprint.issueType)}` });
    } else if (fp) {
      reasons.push({ signal: "issue", detail: `Different issues: ${ISSUE_LABEL(fp.issueType)} and ${ISSUE_LABEL(c.fingerprint.issueType)}` });
    }
    if (apart <= 30) points += w.within30Days;
    reasons.push({ signal: "time", detail: apart === 0 ? "Received the same day" : `${apart} day${apart === 1 ? "" : "s"} apart` });

    const sameCourse = Boolean(fp?.course && c.fingerprint.course && fp.course === c.fingerprint.course);
    const sameAmount = Boolean(fp?.amount && c.fingerprint.amount && fp.amount === c.fingerprint.amount);
    if (sameCourse || sameAmount) {
      points += w.sameCourseOrAmount;
      reasons.push({
        signal: "detail",
        detail: sameAmount ? `Same amount ₹${c.fingerprint.amount!.toLocaleString("en-IN")}` : `Same course ${c.fingerprint.course}`,
      });
    }
    if (type === "OVERLAP") {
      reasons.push({ signal: "bureau", detail: `Still open in ${other.bureau.name} (${other.caseNo})` });
    }

    relations.push({
      type,
      other: { id: other.id, caseNo: other.caseNo, status: other.status, bureau: other.bureau },
      confidence: Math.min(100, points),
      reasons,
    });
  }

  return relations.sort((x, y) => y.confidence - x.confidence).slice(0, detection.maxSuggestionsPerCase);
}
