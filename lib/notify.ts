import type { NextRequest } from "next/server";
import { roleLabel, type Role } from "@/lib/schemas";

// Tells the team that someone opened the demo, two independent ways (either can be unset):
//   push:  NOTIFY_URL, an ntfy.sh topic (https://ntfy.sh/<long random name>) for the ntfy app
//   email: NOTIFY_EMAIL via Resend (RESEND_API_KEY). ntfy.sh refuses anonymous email, and an
//          Email header made it drop the push too, so email goes separately.
// Scripts (the rehearsal) are skipped so only real browsers ping.

const COUNTRIES = new Intl.DisplayNames(["en"], { type: "region" });

// Vercel sends the state as its ISO 3166-2 code; spell out India's so the alert reads naturally.
const INDIAN_STATES: Record<string, string> = {
  AN: "Andaman and Nicobar", AP: "Andhra Pradesh", AR: "Arunachal Pradesh", AS: "Assam", BR: "Bihar",
  CH: "Chandigarh", CT: "Chhattisgarh", CG: "Chhattisgarh", DH: "Dadra and Nagar Haveli and Daman and Diu",
  DN: "Dadra and Nagar Haveli", DD: "Daman and Diu", DL: "Delhi", GA: "Goa", GJ: "Gujarat", HR: "Haryana",
  HP: "Himachal Pradesh", JK: "Jammu and Kashmir", JH: "Jharkhand", KA: "Karnataka", KL: "Kerala", LA: "Ladakh",
  LD: "Lakshadweep", MP: "Madhya Pradesh", MH: "Maharashtra", MN: "Manipur", ML: "Meghalaya", MZ: "Mizoram",
  NL: "Nagaland", OR: "Odisha", OD: "Odisha", PY: "Puducherry", PB: "Punjab", RJ: "Rajasthan", SK: "Sikkim",
  TN: "Tamil Nadu", TG: "Telangana", TS: "Telangana", TR: "Tripura", UP: "Uttar Pradesh", UT: "Uttarakhand",
  UK: "Uttarakhand", WB: "West Bengal",
};

/** "Phone · Chrome on Android" from the browser's user agent; good enough for a heads-up. */
export function describeDevice(agent: string) {
  const kind = /iPad|Tablet/.test(agent) ? "Tablet" : /Mobi|Android|iPhone/.test(agent) ? "Phone" : "Computer";
  const os =
    /iPhone|iPad/.test(agent) ? "iOS"
    : /Android/.test(agent) ? "Android"
    : /Windows/.test(agent) ? "Windows"
    : /Mac OS X/.test(agent) ? "macOS"
    : /CrOS/.test(agent) ? "ChromeOS"
    : /Linux/.test(agent) ? "Linux"
    : "unknown system";
  const browser =
    /Edg\//.test(agent) ? "Edge"
    : /OPR\/|Opera/.test(agent) ? "Opera"
    : /SamsungBrowser/.test(agent) ? "Samsung Internet"
    : /Firefox\/|FxiOS/.test(agent) ? "Firefox"
    : /Chrome\/|CriOS/.test(agent) ? "Chrome"
    : /Safari\//.test(agent) ? "Safari"
    : "a browser";
  return `${kind} · ${browser} on ${os}`;
}

/** "Chennai, Tamil Nadu, India" from Vercel's location headers; empty off Vercel. */
function describePlace(req: NextRequest) {
  const read = (name: string) => {
    const v = req.headers.get(name);
    return v ? decodeURIComponent(v) : null;
  };
  const country = read("x-vercel-ip-country");
  const region = read("x-vercel-ip-country-region");
  let countryName = country;
  try {
    if (country) countryName = COUNTRIES.of(country) ?? country;
  } catch {
    // Unknown code: keep it as sent.
  }
  const state = region && (country === "IN" ? (INDIAN_STATES[region] ?? region) : region);
  return [read("x-vercel-ip-city"), state, countryName].filter(Boolean).join(", ");
}

export async function notifyDemoVisit(req: NextRequest, role: Role) {
  const agent = req.headers.get("user-agent") ?? "";
  if (!agent.includes("Mozilla")) return;

  const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date());
  const title = `CaseLink visit: ${roleLabel[role]}`;
  const place = describePlace(req);
  const lines = [
    `Someone signed in to CaseLink as ${roleLabel[role]}.`,
    `Device: ${describeDevice(agent)}`,
    `Location: ${place ? `${place} (approximate, from the internet connection)` : "unknown"}`,
    `Time: ${time} IST`,
  ];
  await Promise.all([sendPush(title, lines), sendEmail(title, lines)]);
}

async function sendPush(title: string, lines: string[]) {
  const url = process.env.NOTIFY_URL;
  if (!url) return;
  await post(url, { Title: title, Tags: "eyes", Priority: "high" }, lines.join("\n"));
}

async function sendEmail(title: string, lines: string[]) {
  const to = process.env.NOTIFY_EMAIL;
  const key = process.env.RESEND_API_KEY;
  if (!to || !key) return;
  // Resend's shared sender works without a domain, but only to the address the account signed up with.
  const from = process.env.NOTIFY_FROM || "CaseLink <onboarding@resend.dev>";
  await post(
    "https://api.resend.com/emails",
    { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    JSON.stringify({ from, to: [to], subject: title, text: lines.join("\n") }),
  );
}

async function post(url: string, headers: Record<string, string>, body: string) {
  try {
    const res = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(5000) });
    if (!res.ok) console.error(`Visit alert to ${new URL(url).host} failed: ${res.status} ${await res.text()}`);
  } catch (err) {
    // A missed notification must never break sign-in.
    console.error("Visit alert failed:", err);
  }
}
