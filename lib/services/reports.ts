import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { errors } from "@/lib/api";
import { regionScope, type CurrentUser } from "@/lib/auth";
import { addDays, daysBetween, now, toDateOnly } from "@/lib/clock";
import { statusBucket, statusLabel, type ReportQuery, type ReportType } from "@/lib/schemas";
import { formatDate } from "@/lib/utils";

// Reports (blueprint screen 9). Each report is a plain table: the screen previews it, and the
// same rows become CSV or PDF, so what officers see is exactly what they export.

export type Column = { key: string; label: string; numeric?: boolean };
export type Report = {
  type: ReportType;
  title: string;
  subtitle: string;
  columns: Column[];
  rows: Record<string, string | number | null>[];
  totals?: Record<string, string | number | null>;
  generatedAt: string;
};

export const REPORT_INFO: Record<ReportType, { title: string; description: string }> = {
  bureau: { title: "Bureau-wise status", description: "Cases per bureau by status, beyond-SLA count and disposal rate." },
  region: { title: "Region-wise status", description: "The same view per regional office." },
  institution: { title: "Institution history", description: "Every case about one institution, across bureaus." },
  ageing: { title: "Ageing of open cases", description: "Open cases per bureau by how long they have been open." },
  disposal: { title: "Disposal rate", description: "Cases disposed in the period, on time or late, and average days taken." },
  overlaps: { title: "Overlaps and coordination", description: "Suggestions raised, linked or rejected, by type." },
  periodic: { title: "Monthly / quarterly", description: "Received, disposed and still open per month or quarter." },
};

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);

type ScopedCase = Prisma.CaseGetPayload<{
  select: {
    id: true; caseNo: true; status: true; receivedOn: true; disposedOn: true; slaDueOn: true; category: true; subject: true; outcome: true;
    bureau: { select: { id: true; code: true; name: true } };
    institution: { select: { id: true; name: true; region: { select: { id: true; code: true; name: true } } } };
    assignedTo: { select: { name: true } };
  };
}>;

async function loadCases(user: CurrentUser, q: ReportQuery, opts: { useDates: boolean }) {
  const region = regionScope(user) ?? q.region;
  const where: Prisma.CaseWhereInput = {
    ...(region ? { institution: { regionId: region } } : {}),
    ...(q.bureau ? { bureauId: q.bureau } : {}),
    ...(q.institution ? { institutionId: q.institution } : {}),
    ...(opts.useDates && (q.from || q.to)
      ? { receivedOn: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } }
      : {}),
  };
  return prisma.case.findMany({
    where,
    orderBy: { receivedOn: "asc" },
    select: {
      id: true, caseNo: true, status: true, receivedOn: true, disposedOn: true, slaDueOn: true, category: true, subject: true, outcome: true,
      bureau: { select: { id: true, code: true, name: true } },
      institution: { select: { id: true, name: true, region: { select: { id: true, code: true, name: true } } } },
      assignedTo: { select: { name: true } },
    },
  });
}

function statusRow(cases: ScopedCase[], today: Date) {
  const count = (b: string) => cases.filter((c) => statusBucket[c.status] === b).length;
  const disposed = cases.filter((c) => c.status === "DISPOSED" && c.disposedOn);
  const avg = disposed.length
    ? Math.round(disposed.reduce((s, c) => s + daysBetween(c.receivedOn, c.disposedOn!), 0) / disposed.length)
    : null;
  return {
    received: cases.length,
    pending: count("pending"),
    underProcess: count("underProcess"),
    transferred: count("transferred"),
    disposed: count("disposed"),
    beyondSla: cases.filter((c) => c.status !== "DISPOSED" && c.slaDueOn && c.slaDueOn < today).length,
    disposalRate: pct(count("disposed"), cases.length),
    avgDays: avg,
  };
}

const STATUS_COLUMNS: Column[] = [
  { key: "received", label: "Received", numeric: true },
  { key: "pending", label: "Pending", numeric: true },
  { key: "underProcess", label: "Under process", numeric: true },
  { key: "transferred", label: "Transferred", numeric: true },
  { key: "disposed", label: "Disposed", numeric: true },
  { key: "beyondSla", label: "Beyond SLA", numeric: true },
  { key: "disposalRate", label: "Disposal rate %", numeric: true },
  { key: "avgDays", label: "Avg days to dispose", numeric: true },
];

function periodLabel(q: ReportQuery) {
  if (!q.from && !q.to) return "All cases";
  return `Received ${q.from ? `from ${formatDate(q.from)}` : ""}${q.from && q.to ? " " : ""}${q.to ? `to ${formatDate(q.to)}` : ""}`;
}

export async function buildReport(user: CurrentUser, type: ReportType, q: ReportQuery): Promise<Report> {
  const at = await now();
  const today = toDateOnly(at);
  const base = { type, title: REPORT_INFO[type].title, generatedAt: at.toISOString() };

  if (type === "bureau" || type === "region") {
    const cases = await loadCases(user, q, { useDates: true });
    const keyOf = (c: ScopedCase) => (type === "bureau" ? c.bureau.name : (c.institution?.region?.name ?? "Unknown region"));
    const names = [...new Set(cases.map(keyOf))].sort();
    return {
      ...base,
      subtitle: periodLabel(q),
      columns: [{ key: "name", label: type === "bureau" ? "Bureau" : "Region" }, ...STATUS_COLUMNS],
      rows: names.map((name) => ({ name, ...statusRow(cases.filter((c) => keyOf(c) === name), today) })),
      totals: { name: "All", ...statusRow(cases, today) },
    };
  }

  if (type === "institution") {
    if (!q.institution) throw errors.badRequest("Choose an institution.", { institution: "Choose an institution" });
    const cases = await loadCases(user, q, { useDates: false });
    const inst = await prisma.institution.findUnique({ where: { id: q.institution }, select: { name: true, permanentId: true } });
    if (!inst) throw errors.notFound("Institution");
    return {
      ...base,
      title: `Institution history: ${inst.name}`,
      subtitle: `Permanent ID ${inst.permanentId} · ${cases.length} cases across ${new Set(cases.map((c) => c.bureau.code)).size} bureaus`,
      columns: [
        { key: "caseNo", label: "Case ID" },
        { key: "bureau", label: "Bureau" },
        { key: "category", label: "Category" },
        { key: "received", label: "Received" },
        { key: "status", label: "Status" },
        { key: "officer", label: "Officer" },
        { key: "disposed", label: "Disposed" },
        { key: "outcome", label: "Outcome" },
      ],
      rows: cases.map((c) => ({
        caseNo: c.caseNo,
        bureau: c.bureau.code,
        category: c.category,
        received: formatDate(c.receivedOn),
        status: statusLabel[c.status],
        officer: c.assignedTo?.name ?? "",
        disposed: c.disposedOn ? formatDate(c.disposedOn) : "",
        outcome: c.outcome ?? "",
      })),
    };
  }

  if (type === "ageing") {
    const cases = (await loadCases(user, q, { useDates: false })).filter((c) => c.status !== "DISPOSED");
    const buckets = [
      { key: "d15", label: "0–15 days", max: 15 },
      { key: "d30", label: "16–30 days", max: 30 },
      { key: "d60", label: "31–60 days", max: 60 },
      { key: "d60plus", label: "Over 60 days", max: Infinity },
    ];
    const rowFor = (list: ScopedCase[]) => {
      const row: Record<string, number> = { open: list.length };
      for (const b of buckets) row[b.key] = 0;
      for (const c of list) row[buckets.find((b) => daysBetween(c.receivedOn, today) <= b.max)!.key]++;
      return row;
    };
    const names = [...new Set(cases.map((c) => c.bureau.name))].sort();
    return {
      ...base,
      subtitle: `Open cases on ${formatDate(at)}`,
      columns: [{ key: "name", label: "Bureau" }, ...buckets.map((b) => ({ key: b.key, label: b.label, numeric: true })), { key: "open", label: "Open", numeric: true }],
      rows: names.map((name) => ({ name, ...rowFor(cases.filter((c) => c.bureau.name === name)) })),
      totals: { name: "All", ...rowFor(cases) },
    };
  }

  if (type === "disposal") {
    const from = q.from ? new Date(q.from) : addDays(today, -90);
    const to = q.to ? new Date(q.to) : today;
    const cases = (await loadCases(user, q, { useDates: false })).filter((c) => c.disposedOn && c.disposedOn >= from && c.disposedOn <= to);
    const rowFor = (list: ScopedCase[]) => {
      const onTime = list.filter((c) => !c.slaDueOn || c.disposedOn! <= c.slaDueOn).length;
      return {
        disposed: list.length,
        onTime,
        late: list.length - onTime,
        onTimeRate: pct(onTime, list.length),
        avgDays: list.length ? Math.round(list.reduce((s, c) => s + daysBetween(c.receivedOn, c.disposedOn!), 0) / list.length) : null,
      };
    };
    const names = [...new Set(cases.map((c) => c.bureau.name))].sort();
    return {
      ...base,
      subtitle: `Disposed from ${formatDate(from)} to ${formatDate(to)}`,
      columns: [
        { key: "name", label: "Bureau" },
        { key: "disposed", label: "Disposed", numeric: true },
        { key: "onTime", label: "Within SLA", numeric: true },
        { key: "late", label: "Late", numeric: true },
        { key: "onTimeRate", label: "On-time %", numeric: true },
        { key: "avgDays", label: "Avg days to dispose", numeric: true },
      ],
      rows: names.map((name) => ({ name, ...rowFor(cases.filter((c) => c.bureau.name === name)) })),
      totals: { name: "All", ...rowFor(cases) },
    };
  }

  if (type === "overlaps") {
    const region = regionScope(user) ?? q.region;
    const suggestions = await prisma.suggestion.findMany({
      where: {
        ...(region ? { institution: { regionId: region } } : {}),
        ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: addDays(new Date(q.to), 1) } : {}) } } : {}),
      },
      select: { type: true, status: true, confidence: true },
    });
    const groups = await prisma.caseGroup.count({ where: { status: "OPEN", ...(region ? { institution: { regionId: region } } : {}) } });
    const label = { OVERLAP: "Overlap", DUPLICATE: "Duplicate", BRIDGE: "Grievance-to-Regulation Bridge", FALSE_CLOSURE: "Doubtful closure" } as const;
    const rowFor = (list: typeof suggestions) => ({
      raised: list.length,
      pending: list.filter((s) => s.status === "PENDING").length,
      linked: list.filter((s) => s.status === "LINKED").length,
      notRelated: list.filter((s) => s.status === "NOT_RELATED").length,
      avgConfidence: list.length ? Math.round(list.reduce((n, s) => n + s.confidence, 0) / list.length) : null,
    });
    return {
      ...base,
      subtitle: `${q.from || q.to ? periodLabel(q).replace("Received", "Raised") : "All suggestions"} · ${groups} linked case groups open`,
      columns: [
        { key: "name", label: "Type" },
        { key: "raised", label: "Raised", numeric: true },
        { key: "pending", label: "Waiting", numeric: true },
        { key: "linked", label: "Acted on", numeric: true },
        { key: "notRelated", label: "Not related", numeric: true },
        { key: "avgConfidence", label: "Avg confidence %", numeric: true },
      ],
      rows: (Object.keys(label) as (keyof typeof label)[]).map((t) => ({ name: label[t], ...rowFor(suggestions.filter((s) => s.type === t)) })),
      totals: { name: "All", ...rowFor(suggestions) },
    };
  }

  // periodic: month or quarter
  const cases = await loadCases(user, q, { useDates: false });
  const first = cases[0]?.receivedOn ?? today;
  const from = q.from ? new Date(q.from) : first;
  const to = q.to ? new Date(q.to) : today;
  const step = q.period === "quarter" ? 3 : 1;
  const rows: Report["rows"] = [];
  let y = from.getUTCFullYear();
  let m = q.period === "quarter" ? Math.floor(from.getUTCMonth() / 3) * 3 : from.getUTCMonth();
  while (Date.UTC(y, m, 1) <= to.getTime()) {
    const start = new Date(Date.UTC(y, m, 1));
    const end = new Date(Date.UTC(y, m + step, 0));
    const label =
      q.period === "quarter"
        ? `Q${Math.floor(m / 3) + 1} ${y}`
        : new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(start);
    rows.push({
      name: label,
      received: cases.filter((c) => c.receivedOn >= start && c.receivedOn <= end).length,
      disposed: cases.filter((c) => c.disposedOn && c.disposedOn >= start && c.disposedOn <= end).length,
      openAtEnd: cases.filter((c) => c.receivedOn <= end && (!c.disposedOn || c.disposedOn > end)).length,
    });
    m += step;
    if (m >= 12) {
      m -= 12;
      y++;
    }
  }
  return {
    ...base,
    title: q.period === "quarter" ? "Quarterly summary" : "Monthly summary",
    subtitle: `${formatDate(from)} to ${formatDate(to)}`,
    columns: [
      { key: "name", label: q.period === "quarter" ? "Quarter" : "Month" },
      { key: "received", label: "Received", numeric: true },
      { key: "disposed", label: "Disposed", numeric: true },
      { key: "openAtEnd", label: "Open at end", numeric: true },
    ],
    rows,
  };
}

export function toCsv(r: Report): string {
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [r.columns.map((c) => cell(c.label)).join(",")];
  for (const row of [...r.rows, ...(r.totals ? [r.totals] : [])]) lines.push(r.columns.map((c) => cell(row[c.key])).join(","));
  // BOM so Excel opens ₹ and Hindi text correctly.
  return `﻿${lines.join("\r\n")}\r\n`;
}
