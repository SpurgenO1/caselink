// Lead Bureau Protocol (blueprint section 4): one lead, the other bureaus observe.

type Member = { bureauId: string; bureauCode: string; status: string; receivedOn: Date };

const REGULATORY_ACTION = ["UNDER_PROCESS", "AWAITING_REPLY", "REOPENED"];

/**
 * Default suggestion for the lead: the regulatory bureau if it has started action on one of its
 * cases, otherwise the bureau with the earliest case. Officers propose; senior management confirms.
 */
export function defaultLead(members: Member[], regulatoryBureau: string): string | null {
  const regulator = members.find((m) => m.bureauCode === regulatoryBureau && REGULATORY_ACTION.includes(m.status));
  if (regulator) return regulator.bureauId;
  const earliest = [...members].sort((a, b) => a.receivedOn.getTime() - b.receivedOn.getTime())[0];
  return earliest?.bureauId ?? null;
}

/** LINKED on every member; OBSERVER on members outside the lead bureau. */
export function groupFlags(current: string[], bureauId: string, leadBureauId: string | null): string[] {
  const flags = new Set(current);
  flags.add("LINKED");
  if (leadBureauId && bureauId !== leadBureauId) flags.add("OBSERVER");
  else flags.delete("OBSERVER");
  return [...flags];
}
