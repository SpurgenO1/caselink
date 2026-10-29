import { timingSafeEqual } from "node:crypto";
import { errors, route } from "@/lib/api";
import { runChecks } from "@/lib/engines/sla/check";

export const dynamic = "force-dynamic";

function secretMatches(given: string | null | undefined, expected: string | undefined) {
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Called hourly by Supabase pg_cron (prisma/sql/02-cron-sla-check.sql). Rejects calls without x-job-secret. */
export const POST = route(async (req) => {
  if (!secretMatches(req.headers.get("x-job-secret"), process.env.JOB_SECRET)) throw errors.unauthorized();
  return runChecks();
});

/**
 * Called daily by Vercel Cron (vercel.json), which sends "Authorization: Bearer $CRON_SECRET".
 * Besides the SLA check, the daily database hit keeps a free Supabase project from pausing.
 */
export const GET = route(async (req) => {
  const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!secretMatches(bearer, process.env.CRON_SECRET)) throw errors.unauthorized();
  return runChecks();
});
