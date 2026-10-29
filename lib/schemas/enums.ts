import { z } from "zod";

// Mirrors the enums in prisma/schema.prisma. Screens show the labels, never the raw values.

export const roles = [
  "RB_OFFICER",
  "PGRC_OFFICER",
  "CELL_OFFICER",
  "REGIONAL_OFFICER",
  "SENIOR_MANAGEMENT",
  "ADMIN",
] as const;
export const Role = z.enum(roles);
export type Role = z.infer<typeof Role>;

export const roleLabel: Record<Role, string> = {
  RB_OFFICER: "Regulation Bureau officer",
  PGRC_OFFICER: "Public Grievance Redressal Cell officer",
  CELL_OFFICER: "Cell officer",
  REGIONAL_OFFICER: "Regional officer",
  SENIOR_MANAGEMENT: "Senior management",
  ADMIN: "Administrator",
};

export const caseStatuses = [
  "RECEIVED",
  "ASSIGNED",
  "UNDER_PROCESS",
  "AWAITING_REPLY",
  "TRANSFERRED",
  "DISPOSED",
  "REOPENED",
] as const;
export const CaseStatus = z.enum(caseStatuses);
export type CaseStatus = z.infer<typeof CaseStatus>;

export const statusLabel: Record<CaseStatus, string> = {
  RECEIVED: "Received",
  ASSIGNED: "Assigned",
  UNDER_PROCESS: "Under process",
  AWAITING_REPLY: "Awaiting reply",
  TRANSFERRED: "Transferred",
  DISPOSED: "Disposed",
  REOPENED: "Reopened",
};

export type StatusBucket = "pending" | "underProcess" | "transferred" | "disposed";

/** Which dashboard bucket each status counts in. */
export const statusBucket: Record<CaseStatus, StatusBucket> = {
  RECEIVED: "pending",
  ASSIGNED: "pending",
  UNDER_PROCESS: "underProcess",
  AWAITING_REPLY: "underProcess",
  REOPENED: "underProcess",
  TRANSFERRED: "transferred",
  DISPOSED: "disposed",
};

export const openStatuses = caseStatuses.filter((s) => s !== "DISPOSED");

export const caseFlags = [
  "ESCALATED",
  "BEYOND_SLA",
  "LINKED",
  "OBSERVER",
  "ORPHAN",
  "PING_PONG",
  "DOUBTFUL_CLOSURE",
] as const;
export const CaseFlag = z.enum(caseFlags);
export type CaseFlag = z.infer<typeof CaseFlag>;

export const flagLabel: Record<CaseFlag, string> = {
  ESCALATED: "Escalated",
  BEYOND_SLA: "Beyond timeline",
  LINKED: "Linked",
  OBSERVER: "Observer",
  ORPHAN: "Transfer not accepted",
  PING_PONG: "Ping-pong",
  DOUBTFUL_CLOSURE: "Doubtful closure",
};

export const alertTypes = [
  "OVERLAP",
  "DUPLICATE",
  "PENDING",
  "SLA_WARNING",
  "SLA_BREACH",
  "ESCALATION",
  "ORPHAN",
  "PING_PONG",
  "FALSE_CLOSURE",
  "BRIDGE",
  "ACK_REQUEST",
  "COORDINATION_NOTE",
] as const;
export const AlertType = z.enum(alertTypes);
export type AlertType = z.infer<typeof AlertType>;

export const AlertLevel = z.enum(["INFO", "WARNING", "CRITICAL"]);
export type AlertLevel = z.infer<typeof AlertLevel>;

export const suggestionTypes = ["DUPLICATE", "OVERLAP", "BRIDGE", "FALSE_CLOSURE"] as const;
export const SuggestionType = z.enum(suggestionTypes);
export type SuggestionType = z.infer<typeof SuggestionType>;

export const categories = [
  "Fee refund",
  "Faculty",
  "Infrastructure",
  "Certificate withheld",
  "Admission",
  "Safety",
  "Approval conditions",
  "Other",
] as const;
export const Category = z.enum(categories);
export type Category = z.infer<typeof Category>;

export const sources = [
  "Online portal",
  "Email",
  "Letter",
  "Ministry reference",
  "Regional office",
  "Suo motu",
] as const;
export const Source = z.enum(sources);

/** Bureau officers act on their own bureau's cases; regional officers on their region's. */
export const OFFICER_ROLES: Role[] = ["RB_OFFICER", "PGRC_OFFICER", "CELL_OFFICER"];
export const CASE_WORKER_ROLES: Role[] = [...OFFICER_ROLES, "REGIONAL_OFFICER"];

/** Alert keys that clear themselves when the condition goes away (SLA check, acknowledgements). */
export const selfClearingAlertPrefixes = ["sla-warn:", "sla-breach:", "escalation:", "stale:", "orphan:", "pingpong:", "ack-stale:", "ack:"];
