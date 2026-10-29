import { outcomeDirection, outcomeTypeLabel, type OutcomeType } from "@/lib/schemas";

// Contradiction check (blueprint "Relationship detection"): two linked cases disposed with
// opposite outcomes, e.g. one bureau upholds a complaint the other found not substantiated.
// Flag both and the group; officers decide what to do about it.

export type DisposedMember = { id: string; caseNo: string; bureauId: string; bureauName: string; outcomeType: string | null };
export type Contradiction = { a: DisposedMember; b: DisposedMember; detail: string };

const direction = (t: string | null) => (t && t in outcomeDirection ? outcomeDirection[t as OutcomeType] : null);

export function findContradictions(members: DisposedMember[]): Contradiction[] {
  const out: Contradiction[] = [];
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const [a, b] = [members[i], members[j]];
      const da = direction(a.outcomeType);
      const db = direction(b.outcomeType);
      if (!da || !db || da === db) continue;
      out.push({
        a,
        b,
        detail: `${a.caseNo} (${a.bureauName}): ${outcomeTypeLabel[a.outcomeType as OutcomeType].toLowerCase()} · ${b.caseNo} (${b.bureauName}): ${outcomeTypeLabel[b.outcomeType as OutcomeType].toLowerCase()}`,
      });
    }
  }
  return out;
}
