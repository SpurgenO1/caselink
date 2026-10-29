import { z } from "zod";
import { CaseStatus, Category, Source } from "./enums";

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
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});
export type CaseListQuery = z.infer<typeof CaseListQuery>;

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
});
export type CreateCaseInput = z.infer<typeof CreateCaseInput>;

const remarks = z.string().trim().min(3, "Add a short remark").max(2000);

export const RecordActionInput = z.object({
  kind: z.enum(["START", "NOTICE_SENT", "REPLY_RECEIVED", "NOTE"]),
  remarks,
});
export type RecordActionInput = z.infer<typeof RecordActionInput>;

export const AssignInput = z.object({ assigneeId: z.string().uuid(), remarks: optional(remarks) });

export const TransferInput = z.object({
  toBureauId: z.string().uuid("Choose a bureau"),
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters").max(2000),
});

export const AcceptInput = z.object({ remarks: optional(remarks) });

export const DisposeInput = z.object({
  outcome: z.string().trim().min(10, "Record the outcome in at least 10 characters").max(2000),
  remarks: optional(remarks),
});

export const ReopenInput = z.object({
  reason: z.string().trim().min(10, "Give a reason of at least 10 characters").max(2000),
});
