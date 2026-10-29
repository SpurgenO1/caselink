import type { CaseStatus } from "./enums";

// The case lifecycle. lib/services/cases.ts is the only code that changes cases.status (rule 9);
// it checks every move against this table. Screens use it to show only the buttons that apply.

export const caseActions = ["ASSIGN", "START", "NOTICE_SENT", "REPLY_RECEIVED", "NOTE", "TRANSFER", "ACCEPT", "DISPOSE", "REOPEN"] as const;
export type CaseAction = (typeof caseActions)[number];

/** Status a case moves to for each action, by current status. Missing = not allowed. */
export const transitions: Record<CaseAction, Partial<Record<CaseStatus, CaseStatus>>> = {
  ASSIGN: { RECEIVED: "ASSIGNED", ASSIGNED: "ASSIGNED" },
  START: { ASSIGNED: "UNDER_PROCESS" },
  NOTICE_SENT: { UNDER_PROCESS: "AWAITING_REPLY", REOPENED: "AWAITING_REPLY" },
  REPLY_RECEIVED: { AWAITING_REPLY: "UNDER_PROCESS" },
  NOTE: {
    RECEIVED: "RECEIVED",
    ASSIGNED: "ASSIGNED",
    UNDER_PROCESS: "UNDER_PROCESS",
    AWAITING_REPLY: "AWAITING_REPLY",
    REOPENED: "REOPENED",
    TRANSFERRED: "TRANSFERRED",
    DISPOSED: "DISPOSED",
  },
  TRANSFER: {
    RECEIVED: "TRANSFERRED",
    ASSIGNED: "TRANSFERRED",
    UNDER_PROCESS: "TRANSFERRED",
    AWAITING_REPLY: "TRANSFERRED",
    REOPENED: "TRANSFERRED",
  },
  ACCEPT: { TRANSFERRED: "ASSIGNED" },
  DISPOSE: { ASSIGNED: "DISPOSED", UNDER_PROCESS: "DISPOSED", AWAITING_REPLY: "DISPOSED", REOPENED: "DISPOSED" },
  REOPEN: { DISPOSED: "REOPENED" },
};

export function nextStatus(action: CaseAction, from: CaseStatus): CaseStatus | null {
  return transitions[action][from] ?? null;
}

/** Final actions: the Lead Bureau Protocol (phase 3) holds these for observers. */
export const finalActions: CaseAction[] = ["DISPOSE", "TRANSFER"];

export const actionLabel: Record<CaseAction, string> = {
  ASSIGN: "Assign officer",
  START: "Start review",
  NOTICE_SENT: "Notice sent to institution",
  REPLY_RECEIVED: "Reply received",
  NOTE: "Add remark",
  TRANSFER: "Transfer",
  ACCEPT: "Accept transfer",
  DISPOSE: "Dispose",
  REOPEN: "Reopen",
};

/** Steps shown on the lifecycle stepper, in order. */
export const stepperSteps: { status: CaseStatus; label: string }[] = [
  { status: "RECEIVED", label: "Received" },
  { status: "ASSIGNED", label: "Assigned" },
  { status: "UNDER_PROCESS", label: "Under process" },
  { status: "AWAITING_REPLY", label: "Awaiting reply" },
  { status: "DISPOSED", label: "Disposed" },
];
