import type { NextRequest } from "next/server";
import { roleLabel, type Role } from "@/lib/schemas";

// Tells the team on their phones that someone opened the demo. NOTIFY_URL is an ntfy.sh topic
// (https://ntfy.sh/<long random name>); anyone subscribed in the ntfy app gets a push. Unset,
// nothing is sent. Scripts (the rehearsal) are skipped so only real browsers ping.

export async function notifyDemoVisit(req: NextRequest, role: Role) {
  const url = process.env.NOTIFY_URL;
  const agent = req.headers.get("user-agent") ?? "";
  if (!url || !agent.includes("Mozilla")) return;

  const place = [req.headers.get("x-vercel-ip-city"), req.headers.get("x-vercel-ip-country")]
    .filter(Boolean)
    .map((s) => decodeURIComponent(s!))
    .join(", ");
  const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date());
  const device = /Mobi|Android|iPhone/.test(agent) ? "phone" : "computer";

  try {
    await fetch(url, {
      method: "POST",
      headers: { Title: `CaseLink visit: ${roleLabel[role]}`, Tags: "eyes", Priority: "high" },
      body: `Someone signed in as ${roleLabel[role]} from a ${device}${place ? ` in ${place}` : ""}, ${time} IST.`,
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // A missed notification must never break sign-in.
  }
}
