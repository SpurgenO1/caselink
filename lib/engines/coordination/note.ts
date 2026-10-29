import { statusLabel, type CaseStatus } from "@/lib/schemas";

// Auto Coordination Note (blueprint section 9): a fixed template filled from the case group.
// No AI: the officer edits the draft, then sends it or downloads it as PDF.

export type NoteFacts = {
  date: string;
  from: { name: string; code: string };
  to: { name: string; code: string };
  institution: { name: string; permanentId: string; district: string | null; state: string | null };
  cases: { caseNo: string; bureauName: string; status: CaseStatus; subject: string }[];
  reasons: string[];
  lead: { name: string; confirmed: boolean } | null;
  pendingAcks: { caseNo: string; action: string; requestedBy: string }[];
  sender: { name: string; role: string };
};

export function buildNoteDraft(f: NoteFacts): string {
  const toCases = f.cases.filter((c) => c.bureauName === f.to.name).map((c) => c.caseNo);
  const leadLine = f.lead
    ? `${f.lead.name} (${f.lead.confirmed ? "confirmed by senior management" : "proposed, awaiting confirmation by senior management"})`
    : "Not yet decided";

  let requested: string;
  if (f.pendingAcks.length && f.lead?.name === f.from.name) {
    requested = f.pendingAcks
      .map((a) => `Your request to ${a.action.toLowerCase()} ${a.caseNo} has been seen. Please share your findings so that the lead bureau can acknowledge it.`)
      .join("\n   ");
  } else if (f.lead && f.lead.name !== f.to.name) {
    requested = `Please share the current findings on ${toCases.join(", ") || "your cases"} and hold any final action until the lead bureau has reviewed them.`;
  } else {
    requested = "Please review the linked cases and indicate the action you propose, so that our actions do not conflict.";
  }

  const lines = [
    "COORDINATION NOTE",
    "",
    `From: ${f.from.name}`,
    `To: ${f.to.name}`,
    `Date: ${f.date}`,
    `Subject: Coordination on cases concerning ${f.institution.name} (Permanent ID ${f.institution.permanentId})`,
    "",
    `1. The following cases about ${f.institution.name}${f.institution.district ? `, ${f.institution.district}` : ""} have been linked in CaseLink:`,
    ...f.cases.map((c) => `   - ${c.caseNo} · ${c.bureauName} · ${statusLabel[c.status]} · ${c.subject}`),
    "",
    "2. Why these cases were linked:",
    ...(f.reasons.length ? f.reasons.map((r) => `   - ${r}`) : ["   - Linked by an officer after review."]),
    "",
    `3. Lead bureau: ${leadLine}`,
    "",
    "4. Action requested:",
    `   ${requested}`,
    "",
    f.sender.name,
    `${f.sender.role}, ${f.from.name}`,
  ];
  return lines.join("\n");
}
