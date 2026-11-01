import type { NextRequest } from "next/server";
import { roleLabel, type Role } from "@/lib/schemas";

// Tells the team that someone opened the demo. NOTIFY_URL is an ntfy.sh topic
// (https://ntfy.sh/<long random name>): anyone subscribed in the ntfy app gets a push, and with
// NOTIFY_EMAIL set ntfy.sh also emails a copy (no account needed). Unset, nothing is sent.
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
  const url = process.env.NOTIFY_URL;
  const agent = req.headers.get("user-agent") ?? "";
  if (!url || !agent.includes("Mozilla")) return;

  const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date());
  const place = describePlace(req) || "Unknown (not on Vercel)";
  const headers: Record<string, string> = { Title: `CaseLink visit: ${roleLabel[role]}`, Tags: "eyes", Priority: "high" };
  if (process.env.NOTIFY_EMAIL) headers.Email = process.env.NOTIFY_EMAIL;

  try {
    await fetch(url, {
      method: "POST",
      headers,
      body: [
        `Someone signed in to CaseLink as ${roleLabel[role]}.`,
        `Device: ${describeDevice(agent)}`,
        `Location: ${place} (approximate, from the internet connection)`,
        `Time: ${time} IST`,
      ].join("\n"),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // A missed notification must never break sign-in.
  }
}
