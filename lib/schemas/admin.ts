import { z } from "zod";
import { EscalationStep } from "./settings";

export const AdvanceClockInput = z.object({ days: z.number().int().min(1).max(365) });

export const SlaRuleInput = z.object({
  id: z.string().uuid().optional(),
  bureauId: z.string().uuid(),
  /** Empty = the bureau's default rule. */
  category: z.string().trim().max(60).nullable(),
  dueDays: z.number().int().min(1).max(365),
  warnBeforeDays: z.number().int().min(0).max(60),
  escalation: z.array(EscalationStep).min(1).max(5),
});
export const SaveSlaRulesInput = z.object({ rules: z.array(SlaRuleInput).min(1).max(100) });
export type SlaRuleInput = z.infer<typeof SlaRuleInput>;
