import { z } from "zod";
import { CaseStatus, Category, OutcomeType, Source } from "./enums";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-29");
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), schema.optional());

export const caseViews = ["my-bureau", "beyond-sla", "linked"] as const;

export const CaseListQuery = z.object({
  q: optional(z.string().trim().max(200)),
  bureau: optional(z.string().uuid()),
  region: optional(z.string().uuid()),
  category: optional(Category),
  status: optional(CaseStatus),
  from: optional(isoDate),
  to: optional(isoDate),
  view: optional(z.enum(caseViews)),
  /** Dashboard KPI buckets: pending = received + assigned, etc. */
  bucket: optional(z.enum(["pending", "underProcess", "transferred", "disposed"])),
  sort: z.enum(["received", "priority"]).default("received"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});
export type CaseListQuery = z.infer<typeof CaseListQuery>;

export const FingerprintInput = z.object({
  issueType: z.string().trim().min(2).max(60),
  year: z.number().int().min(2000).max(2100).nullable(),
  course: z.string().trim().max(60).nullable(),
  amount: z.number().int().min(0).max(1_000_000_000).nullable(),
  remedy: z.string().trim().max(60).nullable(),
});
export type FingerprintInput = z.infer<typeof FingerprintInput>;

/** Clues the officer can add on step 1 to help matching. */
const matchClues = {
  pincode: optional(z.string().trim().regex(/^[1-9]\d{5}$/, "Pincode has 6 digits")),
  district: optional(z.string().trim().max(80)),
};

export const InstitutionMatchQuery = z.object({
  name: z.string().trim().min(3, "Type at least 3 characters").max(300),
  ...matchClues,
});

/** Dry run of a save: fingerprint, institution candidates and likely overlaps. Writes nothing. */
export const CasePreviewInput = z.object({
  rawInstitutionName: z.string().trim().min(3).max(300),
  institutionId: optional(z.string().uuid()),
  description: optional(z.string().max(10_000)),
  category: optional(z.string().max(60)),
  bureauId: optional(z.string().uuid()),
  receivedOn: optional(isoDate),
  fingerprint: optional(FingerprintInput),
  ...matchClues,
});
export type CasePreviewInput = z.infer<typeof CasePreviewInput>;

export const CreateCaseInput = z.object({
  institutionId: optional(z.string().uuid()),
  rawInstitutionName: z.string().trim().min(3, "Enter the institution name as written in the complaint").max(300),
  receivedOn: isoDate,
  source: Source,
  category: Category,
  subject: z.string().trim().min(5, "Subject is too short").max(200),
  description: z.string().trim().min(20, "Describe the complaint in at least 20 characters").max(10_000),
  /** Regional officers and senior management choose the bureau; officers register into their own. */
  bureauId: optional(z.string().uuid()),
  /** Officer-corrected fingerprint; extracted from the text when missing. */
  fingerprint: optional(FingerprintInput),
  ...matchClues,
});
export type CreateCaseInput = z.infer<typeof CreateCaseInput>;

const remarks = z.string().trim().min(3, "Add a short remark").max(2000);

export const RecordActionInput = z.object({
  kind: z.enum(["START", "NOTICE_SENT", "REPLY_RECEIVED", "NOTE"]),
  remarks,
});
export type RecordActionInput = z.infer<typeof RecordActionInput>;

export const AssignInput = z.object({ assigneeId: z.string().uuid(), remarks: optional(remarks) });

/**
 * Sent again after the officer has seen the "linked case still open" warning (action conflict).
 * The reason is required then and goes into the history.
 */
const conflictAck = {
  confirmConflict: z.boolean().optional(),
  conflictReason: optional(z.string().trim().min(10, "Explain why in at least 10 characters").max(2000)),
};
export type ConflictAck = { confirmConflict?: boolean; conflictReason?: string };

export const TransferInput = z.object({
  toBureauId: z.string().uuid("Choose a bureau"),
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters").max(2000),
  ...conflictAck,
});

export const AcceptInput = z.object({ remarks: optional(remarks) });

export const DisposeInput = z.object({
  outcome: z.string().trim().min(10, "Record the outcome in at least 10 characters").max(2000),
  /** Drives the contradiction check. Older callers that omit it record "Other". */
  outcomeType: OutcomeType.default("OTHER"),
  remarks: optional(remarks),
  ...conflictAck,
});

export const ReopenInput = z.object({
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters").max(2000),
});

export const SuggestionListQuery = z.object({
  type: optional(z.enum(["DUPLICATE", "OVERLAP", "BRIDGE", "FALSE_CLOSURE"])),
  status: z.enum(["PENDING", "LINKED", "NOT_RELATED"]).default("PENDING"),
  caseId: optional(z.string().uuid()),
});

export const DecideSuggestionInput = z.object({ remarks: optional(remarks) });

export const VerifyCaseInput = z.object({
  remarks: z.string().trim().min(5, "Say how you verified it").max(2000),
});

export const ReviewClosureInput = z.object({
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters").max(2000),
});

// ---------- coordination ----------

export const ProposeLeadInput = z.object({ bureauId: z.string().uuid("Choose a bureau"), remarks: optional(remarks) });
export const ConfirmLeadInput = z.object({
  /** Senior management may override the proposal with another involved bureau. */
  bureauId: optional(z.string().uuid()),
  remarks: optional(remarks),
});
export const AckDecisionInput = z.object({ remarks: optional(remarks) });
export const SendNoteInput = z.object({
  toBureauId: z.string().uuid("Choose a bureau"),
  body: z.string().trim().min(20, "The note is too short").max(20_000),
});
export const NoteDraftQuery = z.object({ to: optional(z.string().uuid()) });
