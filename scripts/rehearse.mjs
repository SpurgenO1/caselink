#!/usr/bin/env node
// Rehearses the 12-step demo script (docs/DEMO.md) against a running CaseLink, through the same
// API the screens use. Reseeds first, checks every step, stops at the first failure.
//
//   npm run dev              (in another terminal)
//   npm run rehearse         one run
//   npm run rehearse -- 2    two runs in a row (the Phase 6 "done" bar)
//
// BASE_URL defaults to http://localhost:3000. Needs DEMO_ROLE_CARDS=true and DEMO_PASSWORD set.

import { execSync } from "node:child_process";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "") + "/api/v1";
const RUNS = Number(process.argv[2] ?? 1);
const jars = {};

class StepFailed extends Error {}
const check = (ok, message) => {
  if (!ok) throw new StepFailed(message);
};

async function login(role) {
  const res = await fetch(`${BASE}/auth/demo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }) });
  check(res.ok, `demo sign-in as ${role} failed (${res.status}). Is DEMO_ROLE_CARDS=true?`);
  jars[role] = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

async function call(role, method, path, json) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Cookie: jars[role] ?? "", ...(json ? { "Content-Type": "application/json" } : {}) },
    body: json ? JSON.stringify(json) : undefined,
  });
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) return { status: res.status, type, bytes: (await res.arrayBuffer()).byteLength };
  return { status: res.status, ...(await res.json()) };
}
const data = async (...args) => {
  const r = await call(...args);
  check(r.status === 200, `${args[1]} ${args[2]} → ${r.status} ${r.error?.message ?? ""}`);
  return r.data;
};

const PGRC = "PGRC_OFFICER", RB = "RB_OFFICER", SM = "SENIOR_MANAGEMENT", ADMIN = "ADMIN";

const steps = [
  ["1. Senior management dashboard: totals, pending, beyond timeline", async () => {
    const d = await data(SM, "GET", "/dashboard/summary");
    check(d.kpis.total > 50 && d.kpis.beyondTimeline > 0, `unexpected totals ${JSON.stringify(d.kpis)}`);
    return `${d.kpis.total} cases, ${d.kpis.pending} pending, ${d.kpis.beyondTimeline} beyond timeline`;
  }],
  ["2. Search \"Thamirabarani\" → Institution 360 shows every bureau's cases", async (s) => {
    const list = await data(SM, "GET", "/institutions?q=Thamirabarani");
    s.tit = list.rows.find((r) => r.name === "Thamirabarani Institute of Technology");
    check(s.tit, "star institution not found");
    const inst = await data(SM, "GET", `/institutions/${s.tit.id}`);
    const bureaus = inst.perBureau.filter((b) => b.total > 0).length;
    check(bureaus >= 3, `cases in only ${bureaus} bureaus`);
    s.firstCaseOn = inst.firstCaseOn;
    return `${inst.cases.length} cases across ${bureaus} bureaus`;
  }],
  ["3. PGRC types \"Tamirabarani Inst of Tech\": Did you mean… High, with reasons", async (s) => {
    const m = await data(PGRC, "GET", "/institutions/match?name=Tamirabarani%20Inst%20of%20Tech&district=Tirunelveli");
    check(m[0]?.institution.id === s.tit.id && m[0].level === "High", `top match ${m[0]?.institution.name} ${m[0]?.level}`);
    return `${m[0].confidence}% · ${m[0].reasons.map((r) => r.detail).join(" · ")}`;
  }],
  ["4. On save: Potential Overlapping Cases – Coordination Required", async (s) => {
    const c = await data(PGRC, "POST", "/cases", {
      rawInstitutionName: "Tamirabarani Inst of Tech", institutionId: s.tit.id, district: "Tirunelveli",
      receivedOn: s.today, source: "Online portal", category: "Faculty", subject: "No faculty and labs locked",
      description: "I joined B.Tech CSE at Tamirabarani Inst of Tech in 2026. There is no faculty for three subjects and the labs are locked. Please take action.",
    });
    s.newCase = c;
    const sg = await data(PGRC, "GET", `/suggestions?type=OVERLAP&caseId=${c.id}`);
    check(sg.rows.length === 1, "no overlap suggestion raised");
    s.overlap = sg.rows[0];
    return `${c.caseNo} overlaps ${s.overlap.caseB.caseNo} (${s.overlap.confidence}%)`;
  }],
  ["5. RB links in the inbox, alias saved, senior management confirms RB as lead", async (s) => {
    const l = await data(RB, "POST", `/suggestions/${s.overlap.id}/link`, {});
    check(l.aliasesSaved.length === 1, "alias not saved");
    s.groupId = l.groupId;
    await data(SM, "POST", `/groups/${s.groupId}/lead/confirm`, {});
    const g = await data(RB, "GET", `/groups/${s.groupId}`);
    check(g.leadConfirmed && g.leadBureau.code === "RB", `lead ${g.leadBureau?.code} confirmed=${g.leadConfirmed}`);
    return `alias “${l.aliasesSaved[0]}”, lead RB confirmed`;
  }],
  ["6. PGRC disposes the linked case: warning, then held for RB's acknowledgement", async (s) => {
    const me = await data(PGRC, "GET", "/me");
    await data(PGRC, "POST", `/cases/${s.newCase.id}/assign`, { assigneeId: me.user.id });
    await data(PGRC, "POST", `/cases/${s.newCase.id}/actions`, { kind: "START", remarks: "Reviewing faculty records." });
    const warn = await call(PGRC, "POST", `/cases/${s.newCase.id}/dispose`, { outcome: "Faculty appointed; student informed." });
    check(warn.status === 409 && warn.error.code === "ACTION_CONFLICT" && warn.error.needsAck, "no coordination warning");
    const held = await data(PGRC, "POST", `/cases/${s.newCase.id}/dispose`, {
      outcome: "Faculty appointed; student informed.", outcomeType: "UPHELD", confirmConflict: true, conflictReason: "Student grievance resolved; RB inquiry continues.",
    });
    check(held.held, "disposal was not held");
    s.ackId = held.ackRequestId;
    return "409 warning → held for Regulation Bureau";
  }],
  ["7. One-click coordination note from RB to PGRC (and PDF)", async (s) => {
    const draft = await data(RB, "GET", `/groups/${s.groupId}/note-draft`);
    check(draft.body.includes("COORDINATION NOTE") && draft.body.includes(s.newCase.caseNo), "draft missing content");
    const note = await data(RB, "POST", `/groups/${s.groupId}/notes`, { toBureauId: draft.toBureauId, body: draft.body });
    const pdf = await call(RB, "GET", `/groups/${s.groupId}/notes/${note.id}/pdf`);
    check(pdf.status === 200 && pdf.type.includes("pdf"), "note PDF failed");
    const ack = await data(RB, "POST", `/ack-requests/${s.ackId}/approve`, {});
    check(ack.caseStatus === "DISPOSED", "acknowledged disposal did not run");
    return `note sent, PDF ${pdf.bytes} bytes; RB acknowledged → case disposed`;
  }],
  ["8. Bridge: 12 similar PGRC complaints → one systemic RB case", async () => {
    const b = (await data(RB, "GET", "/suggestions?type=BRIDGE")).rows[0];
    check(b?.cluster?.length >= 10, "no bridge card");
    const r = await data(RB, "POST", `/suggestions/${b.id}/create-rb-case`, {});
    check(r.linked >= 10, "complaints not linked");
    return `${r.caseNo} opened with ${r.linked} complaints linked`;
  }],
  ["9. Re-complaint: the earlier closure is flagged doubtful", async (s) => {
    const [sah] = await data(PGRC, "GET", "/institutions/match?name=Sahyadri%20Institute%20of%20Mgmt%2C%20Pune");
    check(sah?.level === "High", "Sahyadri not matched");
    const c = await data(PGRC, "POST", "/cases", {
      rawInstitutionName: "Sahyadri Institute of Mgmt, Pune", institutionId: sah.institution.id, receivedOn: s.today,
      source: "Online portal", category: "Certificate withheld", subject: "Certificates still not returned",
      description: "I complained earlier and the case was closed, but Sahyadri Institute of Management still has not returned my MBA degree certificate and marksheets. Please direct release of certificate.",
    });
    const fc = (await data(PGRC, "GET", `/suggestions?type=FALSE_CLOSURE&caseId=${c.id}`)).rows[0];
    check(fc, "closure not flagged");
    const closed = await data(PGRC, "GET", `/cases/${fc.caseB.id}`);
    check(closed.flags.includes("DOUBTFUL_CLOSURE"), "flag missing");
    return `${fc.caseB.caseNo} marked doubtful (${fc.confidence}%)`;
  }],
  ["10. Admin advances the clock 7 days: breach, escalation, orphan, ping-pong alerts", async () => {
    const adv = await data(ADMIN, "POST", "/admin/clock/advance", { days: 7 });
    try {
      const sm = (await data(SM, "GET", "/alerts")).rows.map((a) => a.type);
      const pg = (await data(PGRC, "GET", "/alerts")).rows.map((a) => a.type);
      for (const t of ["ESCALATION", "ORPHAN", "PING_PONG"]) check(sm.includes(t), `senior management has no ${t} alert`);
      check(pg.includes("SLA_BREACH"), "PGRC has no SLA breach alert");
      return `+7 days: ${adv.check.raised + adv.check.reopened} alerts raised; senior management sees ${sm.length}`;
    } finally {
      await data(ADMIN, "POST", "/admin/clock/reset");
    }
  }],
  ["11. Replay slider on Institution 360 back to a past date", async (s) => {
    const past = new Date(new Date(s.firstCaseOn).getTime() + 14 * 86_400_000).toISOString().slice(0, 10);
    const then = await data(SM, "GET", `/institutions/${s.tit.id}/replay?date=${past}`);
    const now = await data(SM, "GET", `/institutions/${s.tit.id}/replay?date=${s.today}`);
    check(then.cases.length < now.cases.length, `replay did not change (${then.cases.length} vs ${now.cases.length})`);
    return `${past}: ${then.cases.length} case(s) · today: ${now.cases.length}`;
  }],
  ["12. Export bureau-wise and overlap reports; verify the audit chain", async () => {
    for (const type of ["bureau", "overlaps"]) {
      const pdf = await call(SM, "GET", `/reports/${type}?format=pdf`);
      const csv = await call(SM, "GET", `/reports/${type}?format=csv`);
      check(pdf.status === 200 && pdf.type.includes("pdf") && csv.status === 200, `${type} export failed`);
    }
    const v = await data(SM, "GET", "/admin/audit/verify");
    check(v.ok, `audit chain broken at #${v.brokenAtSeq}: ${v.reason}`);
    return `PDF + CSV exported; audit chain intact (${v.checked} actions)`;
  }],
];

let failed = false;
for (let run = 1; run <= RUNS && !failed; run++) {
  console.log(`\nRun ${run} of ${RUNS}: reseeding…`);
  execSync("npm run seed", { stdio: "ignore" });
  for (const role of [PGRC, RB, SM, ADMIN]) await login(role);
  const state = { today: (await data(SM, "GET", "/me")).clock.now.slice(0, 10) };
  const started = Date.now();
  for (const [name, fn] of steps) {
    const t = Date.now();
    try {
      const note = await fn(state);
      console.log(`  ✔ ${name}\n      ${note} (${Date.now() - t} ms)`);
    } catch (err) {
      console.log(`  ✘ ${name}\n      ${err instanceof StepFailed ? err.message : err.stack}`);
      failed = true;
      break;
    }
  }
  if (!failed) console.log(`  All 12 steps passed in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
}
console.log("\nReseeding so the demo starts clean…");
execSync("npm run seed", { stdio: "ignore" });
process.exit(failed ? 1 : 0);
