import type { CaseStatus, Prisma } from "@prisma/client";
import type { Tx } from "@/lib/db";
import { now } from "@/lib/clock";
import { eventHash, GENESIS_HASH } from "./hash";

export type EventInput = {
  type: string;
  caseId?: string | null;
  institutionId?: string | null;
  actorId?: string | null;
  bureauId?: string | null;
  fromStatus?: CaseStatus | null;
  toStatus?: CaseStatus | null;
  remarks?: string | null;
  payload?: Record<string, unknown>;
  /** Defaults to clock.now(). The seed passes past dates to build history. */
  at?: Date;
};

// Serialises writers so each event links to the one before it.
const CHAIN_LOCK = 724_001;

/**
 * Appends one hash-chained row to case_events. Must run inside the same
 * transaction as the change it records (rule 5).
 */
export async function logEvent(tx: Tx, input: EventInput) {
  await tx.$executeRaw`select pg_advisory_xact_lock(${CHAIN_LOCK})`;
  const last = await tx.caseEvent.findFirst({ orderBy: { seq: "desc" }, select: { seq: true, hash: true } });
  const prevHash = last?.hash ?? GENESIS_HASH;
  const seq = (last?.seq ?? 0) + 1;
  const at = input.at ?? (await now());
  const fields = {
    seq,
    caseId: input.caseId ?? null,
    institutionId: input.institutionId ?? null,
    actorId: input.actorId ?? null,
    bureauId: input.bureauId ?? null,
    type: input.type,
    fromStatus: input.fromStatus ?? null,
    toStatus: input.toStatus ?? null,
    remarks: input.remarks ?? null,
    payload: input.payload ?? {},
    at,
  };
  return tx.caseEvent.create({
    data: { ...fields, payload: fields.payload as Prisma.InputJsonValue, prevHash, hash: eventHash(prevHash, fields) },
  });
}
