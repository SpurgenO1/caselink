import { z } from "zod";

// Every threshold, weight and keyword list lives in the settings table (rule 7).
// These are the demo defaults the seed writes; admins change them in Admin.

export const MatchingSettings = z.object({
  trgmThreshold: z.number().min(0).max(1),
  candidateLimit: z.number().int().positive(),
  weights: z.object({
    nameSimilarity: z.number(),
    pincode: z.number(),
    district: z.number(),
    emailDomain: z.number(),
    phone: z.number(),
  }),
  confidence: z.object({ high: z.number(), medium: z.number() }),
  abbreviations: z.record(z.string(), z.string()),
  fillerWords: z.array(z.string()),
});

export const DetectionSettings = z.object({
  duplicateWindowDays: z.number().int().positive(),
  bridgeMinComplaints: z.number().int().positive(),
  bridgeWindowDays: z.number().int().positive(),
  falseClosureDays: z.number().int().positive(),
  orphanDays: z.number().int().positive(),
  pingPongTransfers: z.number().int().positive(),
  staleAssignedDays: z.number().int().positive(),
  /** Days an institution gets to answer a notice before "send reminder" shows. */
  replyDueDays: z.number().int().positive().default(15),
  /** Points that make up a duplicate / overlap suggestion's confidence (0-100). */
  relationWeights: z
    .object({
      sameInstitution: z.number(),
      sameIssue: z.number(),
      within30Days: z.number(),
      sameCourseOrAmount: z.number(),
    })
    .default({ sameInstitution: 50, sameIssue: 25, within30Days: 15, sameCourseOrAmount: 10 }),
  /** At most this many duplicate or overlap suggestions are raised for one new case. */
  maxSuggestionsPerCase: z.number().int().positive().default(5),
  /** Grievance-to-Regulation Bridge: complaints in this bureau... */
  bridgeSourceBureau: z.string().default("PGRC"),
  /** ...become a suggested systemic case in this one. Also the regulatory lead in the Lead Bureau Protocol. */
  regulatoryBureau: z.string().default("RB"),
  /** An acknowledgement request waiting longer than this is escalated to senior management. */
  staleAckDays: z.number().int().positive().default(3),
});

export const FingerprintSettings = z.object({
  issueKeywords: z.record(z.string(), z.array(z.string())),
  urgentIssues: z.array(z.string()),
  courses: z.array(z.string()),
  branches: z.array(z.string()),
  remedyKeywords: z.record(z.string(), z.array(z.string())),
});

export const settingSchemas = {
  matching: MatchingSettings,
  detection: DetectionSettings,
  fingerprint: FingerprintSettings,
  clock_offset_days: z.number().int(),
  last_sla_run_at: z.string().nullable(),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingSchemas)[K]>;

export const defaultSettings: { [K in SettingKey]: SettingValue<K> } = {
  matching: {
    trgmThreshold: 0.35,
    candidateLimit: 5,
    // Blueprint said name x 50, but then a name-only match can never reach High (75), and the
    // demo's "Tamirabarani Inst of Tech" (86% similar) would score 43 and be hidden. With 80 an
    // exact name is High, a close spelling is Medium until the pincode or district agrees, and a
    // generic "... Institute of Technology" lookalike (about 50% similar) stays hidden. Capped at 100.
    weights: { nameSimilarity: 80, pincode: 20, district: 10, emailDomain: 10, phone: 10 },
    confidence: { high: 75, medium: 50 },
    abbreviations: {
      engg: "engineering",
      eng: "engineering",
      inst: "institute",
      instt: "institute",
      tech: "technology",
      coll: "college",
      clg: "college",
      univ: "university",
      mgmt: "management",
      sci: "science",
      "&": "and",
    },
    fillerWords: ["of", "the"],
  },
  detection: {
    duplicateWindowDays: 180,
    bridgeMinComplaints: 10,
    bridgeWindowDays: 60,
    falseClosureDays: 30,
    orphanDays: 3,
    pingPongTransfers: 3,
    staleAssignedDays: 3,
    replyDueDays: 15,
    relationWeights: { sameInstitution: 50, sameIssue: 25, within30Days: 15, sameCourseOrAmount: 10 },
    maxSuggestionsPerCase: 5,
    bridgeSourceBureau: "PGRC",
    regulatoryBureau: "RB",
    staleAckDays: 3,
  },
  fingerprint: {
    issueKeywords: {
      "fee refund": ["refund", "fee", "fees", "caution deposit", "excess fee", "शुल्क", "फीस"],
      faculty: ["faculty", "teacher", "professor", "staff shortage", "lecturer"],
      infrastructure: ["lab", "library", "hostel", "building", "classroom", "infrastructure", "toilet"],
      "certificate withheld": ["certificate", "marksheet", "transcript", "original documents", "प्रमाण पत्र"],
      admission: ["admission", "seat", "capitation", "counselling", "management quota"],
      safety: ["ragging", "harassment", "unsafe", "fire", "assault", "threat"],
    },
    urgentIssues: ["safety"],
    courses: ["B.Tech", "BE", "M.Tech", "MBA", "MCA", "Diploma", "B.Pharm"],
    branches: ["CSE", "ECE", "EEE", "Mech", "Civil", "IT"],
    remedyKeywords: {
      refund: ["refund", "return the fee", "money back"],
      action: ["action against", "take action", "strict action", "penalty"],
      inspection: ["inspection", "inspect", "visit the college"],
      "release of certificate": ["release", "return my certificate", "return certificates"],
    },
  },
  clock_offset_days: 0,
  last_sla_run_at: null,
};

export const EscalationStep = z.object({
  afterDays: z.number().int().min(0),
  to: z.enum(["assigned officer", "bureau head", "senior management"]),
});
export type EscalationStep = z.infer<typeof EscalationStep>;

export const defaultEscalation: EscalationStep[] = [
  { afterDays: 0, to: "assigned officer" },
  { afterDays: 3, to: "bureau head" },
  { afterDays: 7, to: "senior management" },
];
