import { addDays, daysBetween } from "@/lib/clock";
import type { CaseStatus, SettingValue } from "@/lib/schemas";

// "Why is this pending, who must act, what's next" for one case (blueprint section 8).
// Pure function: the case screens call it on read; the SLA check (phase 4) stores it.

export type NextAction = {
  reason: string;
  who: string;
  action: string;
  tone: "normal" | "warning" | "danger" | "done";
};

export type NextActionInput = {
  status: CaseStatus;
  flags: string[];
  slaDueOn: Date | null;
  lastActionAt: Date | null;
  bureauName: string;
  assigneeName: string | null;
  /** Unaccepted transfer, if the case is in transit. */
  pendingTransfer?: { sentAt: Date; toBureauName: string } | null;
  /** Observer final action waiting for the lead bureau (phase 3). */
  pendingAck?: { leadBureauName: string } | null;
};

type Detection = Pick<SettingValue<"detection">, "orphanDays" | "staleAssignedDays" | "replyDueDays">;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function computeNextAction(c: NextActionInput, now: Date, cfg: Detection): NextAction {
  const officer = c.assigneeName ?? `${c.bureauName} (no officer yet)`;

  if (c.status === "DISPOSED") {
    if (c.flags.includes("DOUBTFUL_CLOSURE")) {
      return {
        reason: "A new complaint about the same issue arrived soon after this case was disposed.",
        who: c.bureauName,
        action: "Review closure: reopen it, or mark the new case as genuinely new",
        tone: "warning",
      };
    }
    return { reason: "The case is closed with a recorded outcome.", who: "Nobody", action: "No action needed", tone: "done" };
  }

  if (c.pendingAck) {
    return {
      reason: "An observer bureau's final action is on hold until the lead bureau acknowledges it.",
      who: c.pendingAck.leadBureauName,
      action: "Acknowledge or discuss",
      tone: "warning",
    };
  }

  if (c.status === "TRANSFERRED" && c.pendingTransfer) {
    const waited = daysBetween(c.pendingTransfer.sentAt, now);
    return {
      reason: `Transferred ${plural(waited, "day")} ago and not yet accepted.`,
      who: c.pendingTransfer.toBureauName,
      action: "Accept the case",
      tone: waited >= cfg.orphanDays ? "danger" : "normal",
    };
  }

  const overdueBy = c.slaDueOn ? daysBetween(c.slaDueOn, now) : 0;

  if (c.status === "AWAITING_REPLY" && c.lastActionAt) {
    const replyDue = addDays(c.lastActionAt, cfg.replyDueDays);
    if (daysBetween(replyDue, now) > 0) {
      return {
        reason: `The institution has not replied ${plural(daysBetween(c.lastActionAt, now), "day")} after the notice.`,
        who: "Institution",
        action: "Send reminder notice",
        tone: overdueBy > 0 ? "danger" : "warning",
      };
    }
    if (overdueBy <= 0) {
      return {
        reason: "Notice sent; waiting for the institution's reply.",
        who: "Institution",
        action: "Wait for reply, then record it",
        tone: "normal",
      };
    }
  }

  if (overdueBy > 0) {
    return {
      reason: `Past its SLA date by ${plural(overdueBy, "day")}.`,
      who: officer,
      action: "Record action or escalate",
      tone: "danger",
    };
  }

  if (c.status === "RECEIVED") {
    return { reason: "Registered but no officer has been named.", who: c.bureauName, action: "Assign an officer", tone: "normal" };
  }

  if (c.status === "ASSIGNED") {
    const idle = c.lastActionAt ? daysBetween(c.lastActionAt, now) : 0;
    return {
      reason: idle >= cfg.staleAssignedDays ? `Assigned, but no action for ${plural(idle, "day")}.` : "Assigned; work has not started.",
      who: officer,
      action: "Start review",
      tone: idle >= cfg.staleAssignedDays ? "warning" : "normal",
    };
  }

  const left = c.slaDueOn ? -overdueBy : null;
  return {
    reason: left === null ? "The officer is working on it." : `The officer is working on it; ${plural(left, "day")} left before the SLA date.`,
    who: officer,
    action: "Record action or dispose",
    tone: "normal",
  };
}
