import { timingSafeEqual } from "node:crypto";
import { errors, route } from "@/lib/api";
import { runChecks } from "@/lib/engines/sla/check";

export const dynamic = "force-dynamic";

function secretMatches(given: string | null) {
  const expected = process.env.JOB_SECRET;
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Called hourly by Supabase pg_cron (prisma/sql/02-cron-sla-check.sql). Rejects calls without x-job-secret. */
export const POST = route(async (req) => {
  if (!secretMatches(req.headers.get("x-job-secret"))) throw errors.unauthorized();
  return runChecks();
});
