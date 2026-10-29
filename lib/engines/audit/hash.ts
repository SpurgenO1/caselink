import { createHash } from "node:crypto";

export const GENESIS_HASH = "0".repeat(64);

/** JSON with sorted keys, so Postgres jsonb key reordering never changes a hash. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export type HashedFields = {
  seq: number;
  caseId: string | null;
  institutionId: string | null;
  actorId: string | null;
  bureauId: string | null;
  type: string;
  fromStatus: string | null;
  toStatus: string | null;
  remarks: string | null;
  payload: unknown;
  at: Date;
};

export function eventHash(prevHash: string, e: HashedFields): string {
  // Pick fields explicitly: callers may pass a full row with id, hash and timestamps.
  const body = canonicalJson({
    seq: e.seq,
    caseId: e.caseId,
    institutionId: e.institutionId,
    actorId: e.actorId,
    bureauId: e.bureauId,
    type: e.type,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    remarks: e.remarks,
    payload: e.payload,
    at: e.at.toISOString(),
  });
  return createHash("sha256").update(prevHash).update(body).digest("hex");
}
