# CaseLink (SIH26264)

One Next.js app and one Postgres database. Every complaint from RB, PGRC and other cells lands in one place; the overlap engine links cases about the same institution, explains why, and makes bureaus coordinate before they act. Officers always confirm. The system never merges, closes or decides on its own.

All data in this prototype is fictional.

## Demo day

Follow **[docs/DEMO.md](docs/DEMO.md)**. Before every evaluation, run `npm run rehearse` with the app running. It reseeds, checks all 12 demo steps through the API and reseeds again (use `npm run rehearse -- 2` for two runs in a row).

## Run it on a laptop (local Postgres)

1. Create an empty database called `caselink` in your local PostgreSQL. It needs the `pg_trgm` extension, which ships with the standard Windows installer.
2. Copy `.env.example` to `.env`. Set `DATABASE_URL` and `DIRECT_URL` to the same local connection string. Leave the Supabase values empty: the app then uses **local auth**, where every demo account signs in with `DEMO_PASSWORD`.
3. Run:

   ```sh
   npm install
   npm run db:migrate   # creates the 18 tables and trigram indexes
   npm run seed         # resets demo data; run again any time
   npm run dev
   ```

4. Open http://localhost:3000. Use a role card, or sign in with a demo email and `DEMO_PASSWORD`.

| Demo account | Role |
| --- | --- |
| rb.officer@caselink.example | Regulation Bureau officer |
| pgrc.officer@caselink.example | PGRC officer |
| regional.south@caselink.example | Regional officer (Southern) |
| senior@caselink.example | Senior management |
| admin@caselink.example | Admin |
| rb.officer2, pgrc.officer2, ab.officer, head.rb, head.pgrc @caselink.example | Extra officers and bureau heads |

## Deploy (Vercel + Supabase)

Follow the Hosting section of the blueprint. In short:

- Supabase: run `prisma/sql/01-extensions.sql`, create a private bucket `case-documents`.
- Set `DATABASE_URL` (pooler) and `DIRECT_URL` (direct). Then, from a laptop, run `npm run db:migrate` and `npm run seed`. With `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set, the seed creates the demo users in Supabase Auth.
- Vercel: Root Directory = `CaseLink`, add the variables from `.env.example`.
- Once the SLA check exists, run `prisma/sql/02-cron-sla-check.sql`.

## How the code is laid out

- `app/(app)/*`: screens behind login. `app/api/v1/*`: the only code that touches the database.
- `lib/services/*`: one service per route folder. `lib/engines/*`: matching, coordination, SLA and audit logic.
- `lib/schemas/*`: Zod schemas, enums and settings defaults, shared by forms and routes.
- `lib/clock.ts`: `now()` = real time + `settings.clock_offset_days`. Never call `new Date()` for "now".
- `lib/engines/audit/*`: every write appends a hash-chained `case_events` row. `verifyChain()` recomputes it.

## Matching in one paragraph

The officer types the institution as written. `GET /api/v1/institutions/match` normalizes it and asks Postgres (`pg_trgm`) for similar names and confirmed aliases. Each candidate gets name similarity × 80, plus 20 for the same pincode, 10 for the same district, 10 for the same email domain and 10 for the same phone, capped at 100. High is 75+, Medium is 50–74, and anything lower is hidden. All of these numbers live in `settings.matching`. The blueprint suggested × 50 for the name, but then a name-only match could never reach High, so the default is 80. When the case is saved, `lib/engines/matching/relations.ts` compares it with the institution's other cases and raises Overlap or Duplicate suggestions, each with its reasons. Pressing **Link** puts both cases in one group, proposes a lead bureau and saves the new spelling as an alias. **Not related** is remembered, so that pair is never suggested again.

## Coordination in one paragraph

Linked cases form a **case group** with one lead bureau. An officer proposes the lead; the default is RB if it has started action, otherwise the bureau with the earliest case. Senior management confirms or overrides it. When an officer disposes or transfers a case whose group still has an open case in another bureau, the API answers `409 ACTION_CONFLICT` and the screen shows a warning that needs a reason. If the officer's bureau is an **observer**, the action is not done: it becomes an **acknowledgement request** for the lead bureau. When the lead (or senior management) acknowledges it, the held action runs with the original officer recorded as the actor. The **bridge** scan (after each PGRC save, and in the seed) suggests a systemic RB case when 10+ PGRC complaints share an institution and issue within 60 days. The **false-closure** check flags a closure as doubtful when a complaint on the same issue arrives within 30 days of disposal. Every number lives in `settings.detection`.

## Alerts and the demo clock in one paragraph

`lib/engines/sla/check.ts` (`runChecks()`) works out every timed alert and flag from scratch each run, using `clock.now()`. It raises what is new, reopens what is true again, resolves what has cleared, and logs each change. That makes it safe to run hourly, after every clock move, and after **Reset**, so the demo can be rehearsed any number of times. It runs in three ways: Supabase `pg_cron` calls `POST /api/v1/jobs/sla-check` with the `x-job-secret` header (see `prisma/sql/02-cron-sla-check.sql`), Admin → **Run SLA check now**, and automatically after **+1 / +7 / +30 days** or **Reset**. While the clock is moved, the date pill in the top bar is amber. A fresh seed has no deadline alerts until the first check runs.

## Charts

Chart colours live in `components/dashboard/chart-colors.ts`. They are the first three slots of a palette that passes colour-blind checks for every pair. The app's status-badge colours are deliberately not reused as chart series: blue and violet fail that check. Every chart has a legend or a title naming its one series, value labels, a hover tooltip and a **Show as table** view.

## Timeline Replay

`GET /api/v1/institutions/:id/replay?date=YYYY-MM-DD` rebuilds, at the end of that day in India time, which of the institution's cases had been received, their status (the last `case_events.to_status` up to then) and which bureau held them (from `transfers`). Nothing is stored per day; it is all derived from the hash-chained history.

## Planted demo scenarios (seed)

- **Overlap**: Thamirabarani Institute of Technology has an open RB case ("Thamirabarani Inst. of Tech.") and an open PGRC case ("Tamirabarani Institute of Technology"). Neither complaint cites the Permanent ID.
- **Decoy**: Thamira Polytechnic College is in the same city with a similar name, so the matching has to explain itself.
- **Bridge**: 12 PGRC fee-refund complaints against Vaigai College of Engineering within about 36 days. RB has no case on it. The seed raises the bridge card, so it is waiting in RB's Overlaps inbox.
- **False closure**: a PGRC "certificate withheld" case at Sahyadri Institute of Management, disposed 10 days ago. Re-complaint to type in live:
  > Institution: Sahyadri Institute of Mgmt, Pune · Category: Certificate withheld
  > "I complained earlier and the case was closed, but Sahyadri Institute of Management still has not returned my MBA degree certificate and marksheets. Please direct release of certificate."
- **Ping-pong**: an admission case at Krishna Valley Institute of Technology, transferred RB → PGRC → RB.
- **Orphan**: an Approval Bureau case sent to PGRC 4 days ago, not yet accepted.
- **SLA**: five cases 2–4 days from their SLA date, and four already past it.
- **Hindi**: one PGRC complaint written in Hindi.

## Build status

- [x] Phase 0: schema (18 tables), migration, seed, clock, audit chain, auth (Supabase or local), login, app shell, `/status`
- [x] Phase 1: cases list (search, 6 filter chips, saved views, paging), 3-step registration, case detail (stepper, next action, timeline, documents, fingerprint, transfers), assign / start / notice / reply / remark / transfer / accept / dispose / reopen
- [x] Phase 2: live "Did you mean…" institution matching (pg_trgm + pincode / district / email / phone clues, with reasons), rule-based complaint fingerprint (editable chips), overlap and duplicate detection on save, overlaps inbox with Link / Not related, case groups with a proposed lead bureau, alias learning
- [x] Phase 3: case groups and the Lead Bureau Protocol (propose / confirm / override), action-conflict warning, observer final actions held as acknowledgement requests, coordination note (pre-filled, sent in-app, PDF), Grievance-to-Regulation Bridge, False Closure Detector
- [x] Phase 4: `runChecks()` (SLA reminder, breach, escalation ladder, stale assignments, orphan transfers, ping-pong, stale acknowledgements, bridge scan, next action), cron job route with secret header, demo clock (+1 / +7 / +30, reset, run now), notifications bell, SLA rules editor
- [x] Phase 5: dashboard (needs-your-attention strip, 6 KPI cards that open the filtered list, highlighted overlap, ageing and workload charts with table views, top institutions), Institutions list and Institution 360 (aliases, per-bureau counts, cross-bureau timeline, Timeline Replay slider), 7 reports with CSV / PDF export, Admin thresholds / keywords / users / audit verify
- [x] Phase 6: loading placeholders and retryable error states on every screen, phone menu, page-level error and not-found screens, tidier seed data and history labels, the demo guide (`docs/DEMO.md`) and `npm run rehearse`, which passes all 12 steps twice in a row
- [x] Good-to-have extras: contradiction check (a result type is recorded on dispose), calendar-aware priority, institution responsiveness index, trust network, genuineness check. See the end of `docs/DEMO.md`.
