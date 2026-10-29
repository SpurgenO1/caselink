import { z } from "zod";
import { Role } from "./enums";
import { DetectionSettings, FingerprintSettings, GenuinenessSettings, MatchingSettings, PrioritySettings } from "./settings";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-29");
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), schema.optional());

export const InstitutionListQuery = z.object({
  q: optional(z.string().trim().max(200)),
  page: z.coerce.number().int().min(1).default(1),
});

export const ReplayQuery = z.object({ date: isoDate });

export const reportTypes = ["bureau", "region", "institution", "ageing", "disposal", "overlaps", "periodic"] as const;
export const ReportType = z.enum(reportTypes);
export type ReportType = z.infer<typeof ReportType>;

export const ReportQuery = z.object({
  format: z.enum(["json", "csv", "pdf"]).default("json"),
  from: optional(isoDate),
  to: optional(isoDate),
  bureau: optional(z.string().uuid()),
  region: optional(z.string().uuid()),
  institution: optional(z.string().uuid()),
  period: z.enum(["month", "quarter"]).default("month"),
});
export type ReportQuery = z.infer<typeof ReportQuery>;

/** Admin > Thresholds and Keywords. Each part is optional; only what is sent is saved. */
export const SaveSettingsInput = z.object({
  matching: MatchingSettings.optional(),
  detection: DetectionSettings.optional(),
  fingerprint: FingerprintSettings.optional(),
  priority: PrioritySettings.optional(),
  genuineness: GenuinenessSettings.optional(),
});

export const CreateUserInput = z.object({
  name: z.string().trim().min(3).max(120),
  email: z.string().trim().toLowerCase().email(),
  role: Role,
  bureauId: optional(z.string().uuid()),
  regionId: optional(z.string().uuid()),
  /** Supabase mode only; local mode always uses DEMO_PASSWORD. */
  password: optional(z.string().min(8, "At least 8 characters").max(72)),
});
export const UpdateUserInput = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  role: Role.optional(),
  bureauId: z.string().uuid().nullable().optional(),
  regionId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});
