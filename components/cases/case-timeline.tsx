import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Layers,
  Scale,
  SearchCheck,
  ShieldCheck,
  ShieldX,
  Users,
  CircleDot,
  FilePlus2,
  FileUp,
  GitMerge,
  Link2,
  Unlink,
  Inbox,
  Mail,
  MailOpen,
  MessageSquare,
  PlayCircle,
  RotateCcw,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { statusLabel, type CaseStatus } from "@/lib/schemas";
import { formatDateTime } from "@/lib/utils";

export type CaseEvent = {
  id: string;
  seq: number;
  type: string;
  fromStatus: CaseStatus | null;
  toStatus: CaseStatus | null;
  remarks: string | null;
  payload: Record<string, unknown>;
  at: string;
  hash: string;
  actor: { name: string } | null;
  bureau: { code: string; name: string } | null;
};

const EVENT: Record<string, { label: string; icon: LucideIcon }> = {
  CREATED: { label: "Case registered", icon: FilePlus2 },
  ASSIGNED: { label: "Officer assigned", icon: UserCheck },
  STARTED: { label: "Review started", icon: PlayCircle },
  NOTICE_SENT: { label: "Notice sent to institution", icon: Mail },
  REPLY_RECEIVED: { label: "Reply received", icon: MailOpen },
  REMARK: { label: "Remark added", icon: MessageSquare },
  TRANSFERRED: { label: "Transferred", icon: ArrowLeftRight },
  TRANSFER_ACCEPTED: { label: "Transfer accepted", icon: Inbox },
  DISPOSED: { label: "Disposed", icon: CheckCircle2 },
  REOPENED: { label: "Reopened", icon: RotateCcw },
  DOCUMENT_UPLOADED: { label: "Document uploaded", icon: FileUp },
  STATUS_CHANGED: { label: "Status changed", icon: CircleDot },
  SUGGESTIONS_RAISED: { label: "Possible overlap found", icon: GitMerge },
  LINKED: { label: "Linked with another case", icon: Link2 },
  NOT_RELATED: { label: "Marked not related", icon: Unlink },
  LEAD_PROPOSED: { label: "Lead bureau proposed", icon: Users },
  LEAD_CONFIRMED: { label: "Lead bureau confirmed", icon: Users },
  ACK_REQUESTED: { label: "Final action held for the lead bureau", icon: Clock },
  ACK_APPROVED: { label: "Lead bureau acknowledged", icon: ShieldCheck },
  ACK_OVERRIDDEN: { label: "Senior management acknowledged", icon: ShieldCheck },
  ACK_REJECTED: { label: "Lead bureau did not agree", icon: ShieldX },
  NOTE_SENT: { label: "Coordination note sent", icon: Mail },
  CLOSURE_DOUBTFUL: { label: "Closure marked doubtful", icon: AlertTriangle },
  BRIDGE_SUGGESTED: { label: "Systemic case suggested", icon: Layers },
  ALERT_RAISED: { label: "Alert raised", icon: Bell },
  CONTRADICTION_FOUND: { label: "Opposite outcome on a linked case", icon: Scale },
  VERIFIED: { label: "Complaint verified", icon: SearchCheck },
  GENUINENESS_FLAGGED: { label: "Marked for verification", icon: SearchCheck },
  ALERT_RESOLVED: { label: "Alert cleared", icon: BellOff },
};

/** Generic status changes are labelled by the step they reached. */
const STEP: Partial<Record<CaseStatus, { label: string; icon: LucideIcon }>> = {
  ASSIGNED: { label: "Officer assigned", icon: UserCheck },
  UNDER_PROCESS: { label: "Review started", icon: PlayCircle },
  AWAITING_REPLY: { label: "Notice sent to institution", icon: Mail },
  DISPOSED: { label: "Disposed", icon: CheckCircle2 },
};

/** Time-stamped history: who, which bureau, when, remarks. Newest first. */
export function CaseTimeline({ events }: { events: CaseEvent[] }) {
  return (
    <ol className="relative space-y-5 border-l border-line pl-6">
      {[...events].reverse().map((e) => {
        const step = e.type === "STATUS_CHANGED" && e.toStatus ? STEP[e.toStatus] : undefined;
        const meta = step ?? EVENT[e.type] ?? { label: e.type, icon: CircleDot };
        const Icon = meta.icon;
        const moved = e.fromStatus && e.toStatus && e.fromStatus !== e.toStatus;
        return (
          <li key={e.id} className="relative">
            <span className="absolute top-0.5 -left-[35px] flex size-6 items-center justify-center rounded-full border border-line bg-surface text-accent">
              <Icon className="size-3.5" aria-hidden />
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <p className="font-medium">{meta.label}</p>
              {moved && (
                <p className="text-xs text-muted">
                  {statusLabel[e.fromStatus!]} → {statusLabel[e.toStatus!]}
                </p>
              )}
            </div>
            <p className="text-xs text-muted">
              {formatDateTime(e.at)} · {e.actor?.name ?? "System"}
              {e.bureau && <> · <span title={e.bureau.name}>{e.bureau.code}</span></>}
            </p>
            {e.remarks && <p className="mt-1 text-sm whitespace-pre-wrap">{e.remarks}</p>}
          </li>
        );
      })}
    </ol>
  );
}
