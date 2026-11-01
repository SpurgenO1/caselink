/**
 * Demo data. All institutions, people and complaints are invented (ground rule 6).
 * Re-running resets the database to the same starting point: npm run seed
 */
import { randomUUID } from "node:crypto";
import { PrismaClient, type CaseStatus, type Prisma, type Role } from "@prisma/client";
import { defaultEscalation, defaultSettings } from "../lib/schemas/settings";
import { normalizeName } from "../lib/engines/matching/normalize";
import { eventHash, GENESIS_HASH } from "../lib/engines/audit/hash";
import { addDays, clearClockCache, now, toDateOnly } from "../lib/clock";
import { authMode } from "../lib/session";
import { createSupabaseAdminClient } from "../lib/supabase/admin";
import { scanBridge } from "../lib/services/bridge";
import { addOverlapExamples } from "./seed-overlaps";

const prisma = new PrismaClient();

// ---------- deterministic randomness, so every reseed gives the same data ----------

let rngState = 26264;
function rand() {
  rngState = (rngState * 1103515245 + 12345) % 2147483648;
  return rngState / 2147483648;
}
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

// ---------- organisation ----------

const BUREAUS = [
  { code: "RB", name: "Regulation Bureau" },
  { code: "PGRC", name: "Public Grievance Redressal Cell" },
  { code: "AB", name: "Approval Bureau" },
] as const;
type BureauCode = (typeof BUREAUS)[number]["code"];

const REGIONS = [
  { code: "SRO", name: "Southern Regional Office" },
  { code: "NRO", name: "Northern Regional Office" },
  { code: "WRO", name: "Western Regional Office" },
] as const;
type RegionCode = (typeof REGIONS)[number]["code"];

const USERS: { key: string; name: string; email: string; role: Role; bureau?: BureauCode; region?: RegionCode }[] = [
  { key: "rb1", name: "Meera Raghavan", email: "rb.officer@caselink.example", role: "RB_OFFICER", bureau: "RB" },
  { key: "rb2", name: "Arvind Kulkarni", email: "rb.officer2@caselink.example", role: "RB_OFFICER", bureau: "RB" },
  { key: "pg1", name: "Farhan Siddiqui", email: "pgrc.officer@caselink.example", role: "PGRC_OFFICER", bureau: "PGRC" },
  { key: "pg2", name: "Lakshmi Narayanan", email: "pgrc.officer2@caselink.example", role: "PGRC_OFFICER", bureau: "PGRC" },
  { key: "ab1", name: "Gurpreet Sandhu", email: "ab.officer@caselink.example", role: "CELL_OFFICER", bureau: "AB" },
  { key: "ro1", name: "Selvi Anandan", email: "regional.south@caselink.example", role: "REGIONAL_OFFICER", region: "SRO" },
  { key: "sm1", name: "Dr. Rajeev Menon", email: "senior@caselink.example", role: "SENIOR_MANAGEMENT" },
  { key: "hrb", name: "Kavitha Iyer", email: "head.rb@caselink.example", role: "SENIOR_MANAGEMENT", bureau: "RB" },
  { key: "hpg", name: "Sanjay Bhatt", email: "head.pgrc@caselink.example", role: "SENIOR_MANAGEMENT", bureau: "PGRC" },
  { key: "adm", name: "Nisha Varghese", email: "admin@caselink.example", role: "ADMIN" },
];
const OFFICERS: Record<BureauCode, string[]> = { RB: ["rb1", "rb2"], PGRC: ["pg1", "pg2"], AB: ["ab1"] };

// ---------- institutions ----------

type Inst = {
  key: string;
  name: string;
  district: string;
  state: string;
  pincode: string;
  region: RegionCode;
  domain: string;
  phone: string;
  trust?: boolean;
};

const INSTITUTIONS: Inst[] = [
  { key: "tit", name: "Thamirabarani Institute of Technology", district: "Tirunelveli", state: "Tamil Nadu", pincode: "627003", region: "SRO", domain: "titnellai.edu.example", phone: "0462-2550101" },
  { key: "vaigai", name: "Vaigai College of Engineering", district: "Madurai", state: "Tamil Nadu", pincode: "625009", region: "SRO", domain: "vaigaice.edu.example", phone: "0452-2611200" },
  { key: "kav1", name: "Kaveri Institute of Engineering", district: "Tiruchirappalli", state: "Tamil Nadu", pincode: "620012", region: "SRO", domain: "kaveri-eng.edu.example", phone: "0431-2407700", trust: true },
  { key: "kav2", name: "Kaveri College of Pharmacy", district: "Thanjavur", state: "Tamil Nadu", pincode: "613005", region: "SRO", domain: "kaveri-pharm.edu.example", phone: "04362-230450", trust: true },
  { key: "kav3", name: "Kaveri School of Management", district: "Salem", state: "Tamil Nadu", pincode: "636007", region: "SRO", domain: "kaveri-som.edu.example", phone: "0427-2330900", trust: true },
  { key: "kav4", name: "Kaveri Polytechnic College", district: "Karur", state: "Tamil Nadu", pincode: "639002", region: "SRO", domain: "kaveri-poly.edu.example", phone: "04324-260310", trust: true },
  { key: "nilgiri", name: "Nilgiri Valley College of Engineering", district: "Coimbatore", state: "Tamil Nadu", pincode: "641035", region: "SRO", domain: "nvce.edu.example", phone: "0422-2667100" },
  { key: "coro", name: "Coromandel Institute of Technology", district: "Chennai", state: "Tamil Nadu", pincode: "600097", region: "SRO", domain: "coromandel-it.edu.example", phone: "044-24960000" },
  { key: "thamira", name: "Thamira Polytechnic College", district: "Tirunelveli", state: "Tamil Nadu", pincode: "627011", region: "SRO", domain: "thamirapoly.edu.example", phone: "0462-2581144" },
  { key: "malabar", name: "Malabar College of Engineering", district: "Kozhikode", state: "Kerala", pincode: "673601", region: "SRO", domain: "malabarce.edu.example", phone: "0495-2285500" },
  { key: "krishna", name: "Krishna Valley Institute of Technology", district: "Vijayawada", state: "Andhra Pradesh", pincode: "520007", region: "SRO", domain: "kvit.edu.example", phone: "0866-2470800" },
  { key: "deccan", name: "Deccan Plateau Engineering College", district: "Hyderabad", state: "Telangana", pincode: "500090", region: "SRO", domain: "dpec.edu.example", phone: "040-23046600" },
  { key: "tunga", name: "Tungabhadra Institute of Technology", district: "Ballari", state: "Karnataka", pincode: "583104", region: "SRO", domain: "tungait.edu.example", phone: "08392-242700" },
  { key: "sahyadri", name: "Sahyadri Institute of Management", district: "Pune", state: "Maharashtra", pincode: "411041", region: "WRO", domain: "sahyadri-im.edu.example", phone: "020-24350900" },
  { key: "narmada", name: "Narmada Valley College of Engineering", district: "Vadodara", state: "Gujarat", pincode: "390019", region: "WRO", domain: "nvce-vadodara.edu.example", phone: "0265-2640300" },
  { key: "konkan", name: "Konkan Institute of Technology", district: "Ratnagiri", state: "Maharashtra", pincode: "415612", region: "WRO", domain: "konkanit.edu.example", phone: "02352-229100" },
  { key: "malwa", name: "Malwa Institute of Pharmacy", district: "Indore", state: "Madhya Pradesh", pincode: "452016", region: "WRO", domain: "malwapharm.edu.example", phone: "0731-2590400" },
  { key: "aravalli", name: "Aravalli College of Engineering", district: "Udaipur", state: "Rajasthan", pincode: "313001", region: "WRO", domain: "aravallice.edu.example", phone: "0294-2427600" },
  { key: "sabarmati", name: "Sabarmati School of Computer Applications", district: "Ahmedabad", state: "Gujarat", pincode: "380054", region: "WRO", domain: "sabarmati-sca.edu.example", phone: "079-26851200" },
  { key: "doaba", name: "Doaba Institute of Engineering", district: "Jalandhar", state: "Punjab", pincode: "144001", region: "NRO", domain: "doaba-ie.edu.example", phone: "0181-2223900" },
  { key: "yamuna", name: "Yamuna Vihar College of Technology", district: "North East Delhi", state: "Delhi", pincode: "110053", region: "NRO", domain: "yvct.edu.example", phone: "011-22910400" },
  { key: "shivalik", name: "Shivalik Institute of Management Studies", district: "Dehradun", state: "Uttarakhand", pincode: "248001", region: "NRO", domain: "sims-ddn.edu.example", phone: "0135-2712800" },
  { key: "ganga", name: "Ganga Tarang Engineering College", district: "Varanasi", state: "Uttar Pradesh", pincode: "221005", region: "NRO", domain: "gtec.edu.example", phone: "0542-2369100" },
  { key: "chinar", name: "Chinar Valley Polytechnic", district: "Srinagar", state: "Jammu and Kashmir", pincode: "190006", region: "NRO", domain: "chinarpoly.edu.example", phone: "0194-2421500" },
  { key: "kurukshetra", name: "Kurukshetra Plains Institute of Technology", district: "Karnal", state: "Haryana", pincode: "132001", region: "NRO", domain: "kpit-karnal.edu.example", phone: "0184-2267300" },
];

/** How quickly each institution answers notices, for the responsiveness index. */
const REPLY_PROFILE: Record<string, "fast" | "slow" | "never"> = {
  coro: "fast", nilgiri: "fast", malabar: "fast", narmada: "fast", doaba: "fast", tunga: "fast",
  kav1: "slow", kav2: "slow", kav3: "slow", kav4: "slow", konkan: "slow", aravalli: "slow",
  ganga: "never", malwa: "never", deccan: "never", shivalik: "never",
};

/** Result type for the seeded outcome texts (the contradiction check compares these). */
function outcomeTypeOf(outcome: string) {
  if (/not substantiated|explanation accepted|found satisfactory/i.test(outcome)) return "NOT_SUBSTANTIATED";
  if (/granted/i.test(outcome)) return "OTHER";
  return "UPHELD";
}

// ---------- SLA rules (demo defaults) ----------

const SLA: Record<BureauCode, { dueDays: number; warnBeforeDays: number }> = {
  RB: { dueDays: 45, warnBeforeDays: 5 },
  PGRC: { dueDays: 30, warnBeforeDays: 5 },
  AB: { dueDays: 30, warnBeforeDays: 5 },
};
const SAFETY_DUE_DAYS = 7;

// ---------- case specs ----------

type TransferSpec = { from: BureauCode; to: BureauCode; daysAgo: number; acceptedDaysAgo?: number; reason: string };
type CaseSpec = {
  bureau: BureauCode;
  inst: string;
  raw?: string;
  category: string;
  subject: string;
  description: string;
  source: string;
  daysAgo: number;
  status: CaseStatus;
  officer?: string;
  disposedDaysAgo?: number;
  outcome?: string;
  fp: { issueType: string; year?: number; course?: string; amount?: number; remedy?: string };
  transfers?: TransferSpec[];
  flags?: string[];
};

const OUTCOMES = [
  "Institution complied; refund credited to the student.",
  "Explanation accepted after document review.",
  "Show-cause notice issued; reply found satisfactory.",
  "Complaint not substantiated on verification.",
  "Institution directed to rectify; compliance report received.",
];

const CATEGORY_TEXT: Record<string, { issue: string; subjects: string[]; body: (inst: string) => string }> = {
  "Fee refund": {
    issue: "fee refund",
    subjects: ["Fee not refunded after withdrawal", "Excess fee collected", "Caution deposit not returned"],
    body: (i) => `I withdrew my admission at ${i} within the permitted period but the college has not refunded my fee of Rs ${pick([35000, 48000, 62000, 75000])}. I request a full refund.`,
  },
  Faculty: {
    issue: "faculty",
    subjects: ["Shortage of faculty", "Classes without qualified faculty", "Faculty salaries not paid"],
    body: (i) => `There are not enough faculty members at ${i}. Several B.Tech CSE subjects have had no teacher this semester. Please take action.`,
  },
  Infrastructure: {
    issue: "infrastructure",
    subjects: ["Labs not functional", "Hostel in poor condition", "Library has no books"],
    body: (i) => `The labs and library at ${i} are not usable. Equipment is broken and the hostel building is unsafe. We request an inspection.`,
  },
  "Certificate withheld": {
    issue: "certificate withheld",
    subjects: ["Original certificates withheld", "Transcript not issued", "TC not given after course"],
    body: (i) => `${i} is holding my original certificates and refuses to return them unless I pay extra fees. Please direct release of certificate.`,
  },
  Admission: {
    issue: "admission",
    subjects: ["Capitation fee demanded", "Admission cancelled without reason", "Seat given beyond approved intake"],
    body: (i) => `${i} demanded capitation fee for a management quota seat in the 2026 admission cycle. Please take action against the institution.`,
  },
  "Approval conditions": {
    issue: "other",
    subjects: ["Deviation from approval conditions", "Intake beyond approval", "Land and building norms not met"],
    body: (i) => `Inspection findings indicate ${i} is running courses without meeting approval conditions. Regulatory review required.`,
  },
};

function randomCase(): CaseSpec {
  const inst = pick(INSTITUTIONS.filter((x) => !["tit", "vaigai", "sahyadri"].includes(x.key)));
  const bureau = pick<BureauCode>(["PGRC", "PGRC", "PGRC", "RB", "RB", "AB"]);
  const category = bureau === "RB" ? pick(["Approval conditions", "Faculty", "Infrastructure", "Admission"])
    : bureau === "AB" ? pick(["Approval conditions", "Infrastructure"])
    : pick(["Fee refund", "Certificate withheld", "Faculty", "Infrastructure", "Admission"]);
  const text = CATEGORY_TEXT[category];
  const due = SLA[bureau].dueDays;
  const disposed = rand() < 0.4;
  const daysAgo = disposed ? between(25, 220) : between(2, due - 7);
  const status: CaseStatus = disposed ? "DISPOSED" : pick(["RECEIVED", "ASSIGNED", "UNDER_PROCESS", "UNDER_PROCESS", "AWAITING_REPLY"]);
  return {
    bureau,
    inst: inst.key,
    category,
    subject: pick(text.subjects),
    description: text.body(inst.name),
    source: pick(["Online portal", "Email", "Letter", "Regional office"]),
    daysAgo,
    status,
    disposedDaysAgo: disposed ? daysAgo - between(8, Math.min(due - 2, daysAgo - 2)) : undefined,
    outcome: disposed ? pick(OUTCOMES) : undefined,
    fp: { issueType: text.issue, year: 2026, course: rand() < 0.5 ? "B.Tech CSE" : undefined },
  };
}

function plantedCases(): CaseSpec[] {
  const tit = "Thamirabarani Institute of Technology";
  const cases: CaseSpec[] = [
    // Overlap demo: same institution, two bureaus, different spellings, no Permanent ID in either complaint.
    {
      bureau: "RB", inst: "tit", raw: "Thamirabarani Inst. of Tech.", category: "Approval conditions",
      subject: "Faculty shortage and lab deficiency found during visit",
      description: "Regional office visit report notes faculty shortage in B.Tech ECE and non-functional labs at Thamirabarani Inst. of Tech., Tirunelveli. Regulatory action under consideration.",
      source: "Regional office", daysAgo: 18, status: "UNDER_PROCESS", officer: "rb1",
      fp: { issueType: "faculty", year: 2026, course: "B.Tech ECE", remedy: "inspection" },
    },
    {
      bureau: "PGRC", inst: "tit", raw: "Tamirabarani Institute of Technology", category: "Fee refund",
      subject: "Fee not refunded after withdrawal",
      description: "I cancelled my B.Tech CSE admission at Tamirabarani Institute of Technology in August 2026. The college has not refunded Rs 85,000 even after three reminders. Please help me get my refund.",
      source: "Online portal", daysAgo: 9, status: "ASSIGNED", officer: "pg1",
      fp: { issueType: "fee refund", year: 2026, course: "B.Tech CSE", amount: 85000, remedy: "refund" },
    },
    {
      bureau: "PGRC", inst: "tit", raw: "TIT Tirunelveli", category: "Certificate withheld",
      subject: "Original certificates withheld",
      description: "TIT Tirunelveli is holding my Class 12 and transfer certificates. Please direct release of certificate.",
      source: "Email", daysAgo: 95, status: "DISPOSED", officer: "pg2", disposedDaysAgo: 70,
      outcome: "Institution returned the certificates; student confirmed receipt.",
      fp: { issueType: "certificate withheld", year: 2026, remedy: "release of certificate" },
    },
    {
      bureau: "AB", inst: "tit", raw: tit, category: "Approval conditions",
      subject: "Extension of approval for 2026-27",
      description: `Processing of extension of approval for ${tit} for the academic year 2026-27.`,
      source: "Suo motu", daysAgo: 150, status: "DISPOSED", officer: "ab1", disposedDaysAgo: 124,
      outcome: "Extension of approval granted with conditions on faculty strength.",
      fp: { issueType: "other", year: 2026 },
    },

    // False closure demo: disposed 10 days ago; the re-complaint is entered live (see README).
    {
      bureau: "PGRC", inst: "sahyadri", raw: "Sahyadri Institute of Management, Pune", category: "Certificate withheld",
      subject: "MBA certificates withheld",
      description: "Sahyadri Institute of Management has not returned my original degree and marksheets after I completed the MBA. They demand Rs 20,000 extra.",
      source: "Online portal", daysAgo: 34, status: "DISPOSED", officer: "pg2", disposedDaysAgo: 10,
      outcome: "Institution stated certificates were returned to the student.",
      fp: { issueType: "certificate withheld", year: 2026, course: "MBA", amount: 20000, remedy: "release of certificate" },
    },

    // Ping-pong: RB -> PGRC -> RB.
    {
      bureau: "RB", inst: "krishna", raw: "Krishna Valley Inst. of Technology, Vijayawada", category: "Admission",
      subject: "Admissions beyond sanctioned intake",
      description: "Complaint that Krishna Valley Institute of Technology admitted 40 students beyond its approved B.Tech CSE intake in 2026.",
      source: "Ministry reference", daysAgo: 30, status: "UNDER_PROCESS", officer: "rb2",
      fp: { issueType: "admission", year: 2026, course: "B.Tech CSE", remedy: "action" },
      transfers: [
        { from: "RB", to: "PGRC", daysAgo: 25, acceptedDaysAgo: 24, reason: "Looks like an individual student grievance." },
        { from: "PGRC", to: "RB", daysAgo: 15, acceptedDaysAgo: 14, reason: "Intake violation is a regulatory matter." },
      ],
    },

    // Orphan: AB -> PGRC, not accepted for 4 days.
    {
      bureau: "AB", inst: "deccan", raw: "Deccan Plateau Engg College", category: "Fee refund",
      subject: "Refund of fee after approval withdrawal",
      description: "Students of the discontinued Diploma course at Deccan Plateau Engg College have not received their fee refund.",
      source: "Letter", daysAgo: 12, status: "TRANSFERRED", officer: "ab1",
      fp: { issueType: "fee refund", year: 2026, course: "Diploma", remedy: "refund" },
      transfers: [{ from: "AB", to: "PGRC", daysAgo: 4, reason: "Individual refund grievances belong with PGRC." }],
    },

    // Safety complaint: shows High priority (calendar-aware priority) on the demo date.
    {
      bureau: "PGRC", inst: "tunga", raw: "Tungabhadra Inst. of Technology, Ballari", category: "Safety",
      subject: "Ragging in the first-year hostel",
      description: "First-year B.Tech students in the boys hostel at Tungabhadra Institute of Technology are being ragged by seniors every night since September 2026. The warden has taken no action. Please take strict action.",
      source: "Online portal", daysAgo: 5, status: "ASSIGNED", officer: "pg2",
      fp: { issueType: "safety", year: 2026, course: "B.Tech", remedy: "action" },
    },

    // Hindi complaint (shown correctly; multilingual matching is roadmap).
    {
      bureau: "PGRC", inst: "yamuna", raw: "यमुना विहार कॉलेज ऑफ टेक्नोलॉजी", category: "Fee refund",
      subject: "फीस वापसी नहीं हुई",
      description: "मैंने 2026 में बी.टेक में प्रवेश लिया था और अगस्त में प्रवेश रद्द कर दिया। कॉलेज ने ₹45,000 की फीस अब तक वापस नहीं की है। कृपया शुल्क वापसी के लिए कार्रवाई करें।",
      source: "Letter", daysAgo: 6, status: "RECEIVED",
      fp: { issueType: "fee refund", year: 2026, course: "B.Tech", amount: 45000, remedy: "refund" },
    },
  ];

  // Bridge demo: 12 PGRC fee-refund complaints against one institution within 40 days.
  const students = ["S. Karthik", "R. Divya", "M. Aravind", "P. Nandhini", "K. Surya", "A. Fathima", "V. Prakash", "J. Monica", "T. Harish", "G. Swetha", "B. Imran", "L. Kaviya"];
  students.forEach((student, i) => {
    const amount = [52000, 48000, 61000, 55000, 47000, 58000, 52000, 60000, 49000, 53000, 50000, 56000][i];
    cases.push({
      bureau: "PGRC", inst: "vaigai",
      raw: pick(["Vaigai College of Engineering", "Vaigai Engg College, Madurai", "Vaigai College of Engg."]),
      category: "Fee refund", subject: "Fee not refunded after withdrawal",
      description: `${student}: I withdrew from B.Tech at Vaigai College of Engineering before the cut-off date. Rs ${amount.toLocaleString("en-IN")} has not been refunded.`,
      source: pick(["Online portal", "Email"]), daysAgo: 3 + i * 3,
      status: i < 4 ? "RECEIVED" : i < 9 ? "ASSIGNED" : "UNDER_PROCESS",
      officer: i < 4 ? undefined : OFFICERS.PGRC[i % 2],
      fp: { issueType: "fee refund", year: 2026, course: "B.Tech", amount, remedy: "refund" },
    });
  });

  // A few days from their SLA date (breach after the demo's +7 day jump).
  for (const [bureau, inst, category] of [
    ["PGRC", "nilgiri", "Fee refund"], ["PGRC", "malabar", "Certificate withheld"], ["RB", "narmada", "Faculty"],
    ["AB", "konkan", "Infrastructure"], ["PGRC", "doaba", "Admission"],
  ] as const) {
    const text = CATEGORY_TEXT[category];
    const institution = INSTITUTIONS.find((x) => x.key === inst)!;
    cases.push({
      bureau, inst, category, subject: text.subjects[0], description: text.body(institution.name),
      source: "Online portal", daysAgo: SLA[bureau].dueDays - between(2, 4), status: "UNDER_PROCESS",
      officer: OFFICERS[bureau][0], fp: { issueType: text.issue, year: 2026 },
    });
  }

  // Already past their SLA date.
  for (const [bureau, inst, category, lateBy] of [
    ["PGRC", "ganga", "Certificate withheld", 3], ["PGRC", "aravalli", "Fee refund", 12],
    ["RB", "shivalik", "Infrastructure", 5], ["AB", "malwa", "Approval conditions", 9],
  ] as const) {
    const text = CATEGORY_TEXT[category];
    const institution = INSTITUTIONS.find((x) => x.key === inst)!;
    cases.push({
      bureau, inst, category, subject: text.subjects[1], description: text.body(institution.name),
      source: "Email", daysAgo: SLA[bureau].dueDays + lateBy, status: pick(["UNDER_PROCESS", "AWAITING_REPLY"] as const),
      officer: OFFICERS[bureau][0], fp: { issueType: text.issue, year: 2026 }, flags: ["BEYOND_SLA"],
    });
  }
  return cases;
}

// ---------- helpers ----------

type EventRow = Omit<Prisma.CaseEventCreateManyInput, "seq" | "hash" | "prevHash"> & { at: Date };

async function upsertAuthUsers(): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  if (authMode() !== "supabase") {
    for (const u of USERS) ids[u.key] = randomUUID();
    return ids;
  }
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error("Set DEMO_PASSWORD so the seed can create the demo logins");
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  for (const u of USERS) {
    const existing = data.users.find((x) => x.email === u.email);
    if (existing) {
      await admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true });
      ids[u.key] = existing.id;
    } else {
      const created = await admin.auth.admin.createUser({ email: u.email, password, email_confirm: true });
      if (created.error) throw created.error;
      ids[u.key] = created.data.user.id;
    }
  }
  return ids;
}

async function main() {
  console.log("Resetting CaseLink demo data...");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE
    alerts, coordination_notes, ack_requests, suggestions, documents, transfers, case_events,
    case_fingerprints, institution_aliases, cases, case_groups, institutions, trusts,
    users, sla_rules, settings, regions, bureaus RESTART IDENTITY CASCADE`);

  for (const [key, value] of Object.entries(defaultSettings)) {
    await prisma.setting.create({ data: { key, value: value as Prisma.InputJsonValue } });
  }
  clearClockCache();
  const today = await now();
  const ago = (days: number, hour = 10) => {
    const d = addDays(toDateOnly(today), -days);
    d.setUTCHours(hour - 5, 30); // hour in IST
    return d;
  };

  const bureauId: Record<string, string> = {};
  for (const b of BUREAUS) bureauId[b.code] = (await prisma.bureau.create({ data: b })).id;
  const regionId: Record<string, string> = {};
  for (const r of REGIONS) regionId[r.code] = (await prisma.region.create({ data: r })).id;

  for (const code of Object.keys(SLA) as BureauCode[]) {
    await prisma.slaRule.create({
      data: { bureauId: bureauId[code], category: null, ...SLA[code], escalation: defaultEscalation },
    });
  }
  await prisma.slaRule.create({
    data: {
      bureauId: bureauId.PGRC, category: "Safety", dueDays: SAFETY_DUE_DAYS, warnBeforeDays: 2,
      escalation: [{ afterDays: 0, to: "assigned officer" }, { afterDays: 1, to: "bureau head" }, { afterDays: 2, to: "senior management" }],
    },
  });

  const userIds = await upsertAuthUsers();
  for (const u of USERS) {
    await prisma.user.create({
      data: {
        id: userIds[u.key], name: u.name, email: u.email, role: u.role,
        bureauId: u.bureau ? bureauId[u.bureau] : null, regionId: u.region ? regionId[u.region] : null,
      },
    });
  }

  const trust = await prisma.trust.create({ data: { name: "Kaveri Educational and Charitable Trust" } });
  const matching = defaultSettings.matching;
  const instId: Record<string, string> = {};
  for (const [i, inst] of INSTITUTIONS.entries()) {
    const created = await prisma.institution.create({
      data: {
        permanentId: `1-${(9004417301 + i * 7919).toString()}`,
        name: inst.name,
        normalizedName: normalizeName(inst.name, matching),
        address: `${12 + i * 3}, ${["College Road", "Station Road", "Gandhi Nagar", "Ring Road", "Industrial Estate"][i % 5]}`,
        district: inst.district, state: inst.state, pincode: inst.pincode,
        regionId: regionId[inst.region], emailDomain: inst.domain, phone: inst.phone,
        trustId: inst.trust ? trust.id : null,
      },
    });
    instId[inst.key] = created.id;
  }

  // Cases, transfers and their events.
  const specs = [...plantedCases(), ...Array.from({ length: 52 }, randomCase)];
  specs.sort((a, b) => b.daysAgo - a.daysAgo);
  const counters: Record<string, number> = {};
  const events: EventRow[] = [];
  const caseRows: Prisma.CaseCreateManyInput[] = [];
  const fingerprintRows: Prisma.CaseFingerprintCreateManyInput[] = [];
  const transferRows: Prisma.TransferCreateManyInput[] = [];
  const year = today.getUTCFullYear();

  for (const spec of specs) {
    const id = randomUUID();
    counters[spec.bureau] = (counters[spec.bureau] ?? 0) + 1;
    const caseNo = `${spec.bureau}/${year}/${String(counters[spec.bureau]).padStart(4, "0")}`;
    const institution = INSTITUTIONS.find((x) => x.key === spec.inst)!;
    const received = ago(spec.daysAgo);
    const officerKey = spec.officer ?? OFFICERS[spec.bureau][0];
    const due = spec.category === "Safety" && spec.bureau === "PGRC" ? SAFETY_DUE_DAYS : SLA[spec.bureau].dueDays;
    const slaDue = addDays(toDateOnly(received), due);
    // Steps are spread over the time the case has been worked on (up to disposal, if disposed).
    const span = spec.disposedDaysAgo !== undefined ? spec.daysAgo - spec.disposedDaysAgo : spec.daysAgo;
    const at = (frac: number) => ago(spec.daysAgo - Math.round(span * frac), 11);
    const base = { caseId: id, institutionId: instId[spec.inst] };

    // The case starts in the bureau of the first transfer's sender, or its own bureau.
    let holder: BureauCode = spec.transfers?.[0]?.from ?? spec.bureau;
    let status: CaseStatus = "RECEIVED";
    const push = (e: Omit<EventRow, keyof typeof base>) => events.push({ ...base, ...e });

    push({
      type: "CREATED", at: received, actorId: userIds[OFFICERS[holder][0]], bureauId: bureauId[holder],
      toStatus: "RECEIVED", remarks: "Case registered.",
      payload: { caseNo, source: spec.source, rawInstitutionName: spec.raw ?? institution.name },
    });

    const steps: CaseStatus[] = (() => {
      switch (spec.status) {
        case "RECEIVED": return [];
        case "ASSIGNED": return ["ASSIGNED"];
        case "UNDER_PROCESS": return ["ASSIGNED", "UNDER_PROCESS"];
        case "AWAITING_REPLY": return ["ASSIGNED", "UNDER_PROCESS", "AWAITING_REPLY"];
        case "DISPOSED": return ["ASSIGNED", "UNDER_PROCESS", "DISPOSED"];
        case "TRANSFERRED": return ["ASSIGNED", "UNDER_PROCESS"];
        default: return ["ASSIGNED", "UNDER_PROCESS"];
      }
    })();
    const stepText: Record<string, string> = {
      ASSIGNED: "Assigned to officer.",
      UNDER_PROCESS: "Started review of the complaint.",
      AWAITING_REPLY: "Notice sent to the institution; reply awaited.",
      DISPOSED: spec.outcome ?? "Disposed.",
    };

    // Transfers happen between the case's own steps.
    for (const t of spec.transfers ?? []) {
      if (status === "RECEIVED") {
        push({ type: "STATUS_CHANGED", at: ago(t.daysAgo + 2, 11), actorId: userIds[OFFICERS[holder][0]], bureauId: bureauId[holder], fromStatus: status, toStatus: "ASSIGNED", remarks: stepText.ASSIGNED });
        status = "ASSIGNED";
      }
      const sentAt = ago(t.daysAgo, 15);
      push({ type: "TRANSFERRED", at: sentAt, actorId: userIds[OFFICERS[t.from][0]], bureauId: bureauId[t.from], fromStatus: status, toStatus: "TRANSFERRED", remarks: t.reason, payload: { fromBureau: t.from, toBureau: t.to } });
      status = "TRANSFERRED";
      const acceptedAt = t.acceptedDaysAgo !== undefined ? ago(t.acceptedDaysAgo, 12) : null;
      transferRows.push({
        caseId: id, fromBureauId: bureauId[t.from], toBureauId: bureauId[t.to], reason: t.reason, sentAt,
        acceptedAt, acceptedById: acceptedAt ? userIds[OFFICERS[t.to][0]] : null,
      });
      holder = t.to;
      if (acceptedAt) {
        push({ type: "TRANSFER_ACCEPTED", at: acceptedAt, actorId: userIds[OFFICERS[t.to][0]], bureauId: bureauId[t.to], fromStatus: "TRANSFERRED", toStatus: "ASSIGNED", remarks: "Transfer accepted." });
        status = "ASSIGNED";
      }
    }

    if (status !== "TRANSFERRED") {
      const fracs = [0.08, 0.2, 0.45];
      steps.forEach((step, i) => {
        if (step === status) return;
        const when = step === "DISPOSED" ? ago(spec.disposedDaysAgo!, 16) : spec.transfers ? ago(Math.max(1, (spec.transfers.at(-1)!.acceptedDaysAgo ?? 1) - 2 - i), 11) : at(fracs[i]);
        push({ type: step === "DISPOSED" ? "DISPOSED" : "STATUS_CHANGED", at: when, actorId: userIds[officerKey], bureauId: bureauId[holder], fromStatus: status, toStatus: step, remarks: stepText[step], payload: step === "DISPOSED" ? { outcome: spec.outcome } : {} });
        status = step;
      });
    }

    // Notice-and-reply history before disposal, so the responsiveness index has data:
    // some institutions answer within days, some take weeks, some never answer.
    const profile = REPLY_PROFILE[spec.inst];
    if (profile && spec.status === "DISPOSED" && !spec.transfers && span >= 10) {
      const noticeAgo = spec.daysAgo - Math.round(span * 0.3);
      const replyAfter = profile === "fast" ? between(1, 4) : profile === "slow" ? between(9, 15) : null;
      const extra: EventRow[] = [
        { ...base, type: "NOTICE_SENT", at: ago(noticeAgo, 12), actorId: userIds[officerKey], bureauId: bureauId[holder], fromStatus: "UNDER_PROCESS", toStatus: "AWAITING_REPLY", remarks: stepText.AWAITING_REPLY },
      ];
      if (replyAfter !== null && noticeAgo - replyAfter > spec.disposedDaysAgo!) {
        extra.push({ ...base, type: "REPLY_RECEIVED", at: ago(noticeAgo - replyAfter, 15), actorId: userIds[officerKey], bureauId: bureauId[holder], fromStatus: "AWAITING_REPLY", toStatus: "UNDER_PROCESS", remarks: "Reply received from the institution." });
      } else {
        extra.push({ ...base, type: "REMARK", at: ago(spec.disposedDaysAgo! + 1, 11), actorId: userIds[officerKey], bureauId: bureauId[holder], fromStatus: "AWAITING_REPLY", toStatus: "UNDER_PROCESS", remarks: "No reply from the institution; decided on the record." });
      }
      const disposedAt = events.findIndex((e) => e.caseId === id && e.type === "DISPOSED");
      events.splice(disposedAt, 0, ...extra);
    }

    const caseEvents = events.filter((e) => e.caseId === id);
    const last = caseEvents.at(-1)!;
    caseRows.push({
      id, caseNo, institutionId: instId[spec.inst], rawInstitutionName: spec.raw ?? institution.name,
      receivedOn: toDateOnly(received), source: spec.source, category: spec.category, subject: spec.subject,
      description: spec.description, bureauId: bureauId[holder],
      assignedToId: status === "RECEIVED" || status === "TRANSFERRED" ? null : userIds[officerKey],
      status, flags: spec.flags ?? [], lastActionAt: last.at, lastActionText: last.remarks,
      expectedDisposalOn: slaDue, slaDueOn: slaDue,
      disposedOn: spec.disposedDaysAgo !== undefined ? toDateOnly(ago(spec.disposedDaysAgo)) : null,
      outcome: spec.outcome ?? null,
      outcomeType: spec.outcome ? outcomeTypeOf(spec.outcome) : null,
    });
    fingerprintRows.push({ caseId: id, ...spec.fp });
  }

  await prisma.case.createMany({ data: caseRows });
  await prisma.caseFingerprint.createMany({ data: fingerprintRows });
  await prisma.transfer.createMany({ data: transferRows });

  // Build the hash chain in time order, in memory, so seeding a remote database stays fast.
  events.sort((a, b) => a.at.getTime() - b.at.getTime());
  let prevHash = GENESIS_HASH;
  const chained = events.map((e, i) => {
    const fields = {
      seq: i + 1, caseId: e.caseId ?? null, institutionId: e.institutionId ?? null, actorId: e.actorId ?? null,
      bureauId: e.bureauId ?? null, type: e.type, fromStatus: e.fromStatus ?? null, toStatus: e.toStatus ?? null,
      remarks: e.remarks ?? null, payload: e.payload ?? {}, at: e.at,
    };
    const hash = eventHash(prevHash, fields);
    const row = { ...fields, payload: fields.payload as Prisma.InputJsonValue, prevHash, hash };
    prevHash = hash;
    return row;
  });
  await prisma.caseEvent.createMany({ data: chained });

  // The 12 Vaigai fee-refund complaints already form a cluster: raise the bridge card now,
  // through the same code the app uses, so demo step 8 is ready.
  const bridged = await scanBridge(prisma, defaultSettings.detection, today);
  console.log(`Bridge suggestions raised: ${bridged}`);

  // Two new complaints through the real save path, so the Overlaps inbox has cards to review.
  console.log(`Overlap examples added: ${await addOverlapExamples()}`);

  const counts = await Promise.all([
    prisma.institution.count(), prisma.case.count(), prisma.caseEvent.count(), prisma.user.count(),
  ]);
  console.log(`Done: ${counts[0]} institutions, ${counts[1]} cases, ${counts[2]} events, ${counts[3]} users.`);
  console.log(`Demo logins (${authMode()} auth): ${USERS.map((u) => u.email).join(", ")}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
