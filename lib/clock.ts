import { getSetting } from "@/lib/services/settings";

// All time in CaseLink comes from here (rule 8). now() is real time plus
// settings.clock_offset_days, so the demo clock moves the whole system together.

const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_MS = 5_000;

let cached: { offsetDays: number; readAt: number } | null = null;

export async function offsetDays(): Promise<number> {
  const real = Date.now();
  if (cached && real - cached.readAt < CACHE_MS) return cached.offsetDays;
  const value = await getSetting("clock_offset_days");
  cached = { offsetDays: value, readAt: real };
  return value;
}

export async function now(): Promise<Date> {
  return new Date(Date.now() + (await offsetDays()) * DAY_MS);
}

/** Call after changing the offset so this instance picks it up at once. */
export function clearClockCache() {
  cached = null;
}

/** Midnight UTC of the given instant, for date-only columns. */
export function toDateOnly(at: Date): Date {
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
}

export function addDays(at: Date, days: number): Date {
  return new Date(at.getTime() + days * DAY_MS);
}

export function daysBetween(from: Date, to: Date): number {
  return Math.floor((toDateOnly(to).getTime() - toDateOnly(from).getTime()) / DAY_MS);
}
