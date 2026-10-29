import { daysBetween } from "@/lib/clock";

// Institution responsiveness index: how reliably and how fast an institution answers the notices
// CaseLink sends it, read from the case history. 0–100: 60 points for the share of notices
// answered, 40 for speed (full marks for a same-day reply, none at twice the reply window).

export type NoticeEvent = { caseId: string; type: string; fromStatus: string | null; toStatus: string | null; at: Date };

export type Responsiveness = {
  notices: number;
  answered: number;
  waiting: number;
  overdue: number;
  avgReplyDays: number | null;
  index: number | null;
  label: "Good" | "Fair" | "Poor" | "Not enough data";
};

const isNotice = (e: NoticeEvent) => e.type === "NOTICE_SENT" || (e.type === "STATUS_CHANGED" && e.toStatus === "AWAITING_REPLY");
const isReply = (e: NoticeEvent) =>
  e.type === "REPLY_RECEIVED" || (e.type === "STATUS_CHANGED" && e.fromStatus === "AWAITING_REPLY" && e.toStatus !== "AWAITING_REPLY");

export function computeResponsiveness(events: NoticeEvent[], now: Date, replyDueDays: number, minNotices = 2): Responsiveness {
  const byCase = new Map<string, NoticeEvent[]>();
  for (const e of [...events].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (!byCase.has(e.caseId)) byCase.set(e.caseId, []);
    byCase.get(e.caseId)!.push(e);
  }

  let notices = 0;
  let answered = 0;
  let waiting = 0;
  let overdue = 0;
  const replyDays: number[] = [];
  for (const list of byCase.values()) {
    let open: Date | null = null;
    for (const e of list) {
      if (isNotice(e)) {
        notices++;
        open = e.at;
      } else if (isReply(e) && open) {
        answered++;
        replyDays.push(daysBetween(open, e.at));
        open = null;
      }
    }
    if (open) {
      if (daysBetween(open, now) > replyDueDays) overdue++;
      else waiting++;
    }
  }

  const settled = answered + overdue;
  const avg = replyDays.length ? Math.round((replyDays.reduce((a, b) => a + b, 0) / replyDays.length) * 10) / 10 : null;
  if (settled < minNotices) return { notices, answered, waiting, overdue, avgReplyDays: avg, index: null, label: "Not enough data" };

  const rate = answered / settled;
  const speed = avg === null ? 0 : Math.max(0, 1 - avg / (2 * replyDueDays));
  const index = Math.round(rate * 60 + speed * 40);
  return { notices, answered, waiting, overdue, avgReplyDays: avg, index, label: index >= 70 ? "Good" : index >= 40 ? "Fair" : "Poor" };
}
