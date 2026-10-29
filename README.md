# CaseLink (SIH26264)

One Next.js app and one Postgres database. Every complaint from RB, PGRC and other cells lands in one place; the overlap engine links cases about the same institution, explains why, and makes bureaus coordinate before they act. Officers always confirm. The system never merges, closes or decides on its own.

All data in this prototype is fictional.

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

## Planted demo scenarios (seed)

- **Overlap**: Thamirabarani Institute of Technology has an open RB case ("Thamirabarani Inst. of Tech.") and an open PGRC case ("Tamirabarani Institute of Technology"). Neither complaint cites the Permanent ID.
- **Decoy**: Thamira Polytechnic College is in the same city with a similar name, so the matching has to explain itself.
- **Bridge**: 12 PGRC fee-refund complaints against Vaigai College of Engineering within about 36 days. RB has no case on it.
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
- [ ] Phase 2: matching
- [ ] Phase 3: coordination
- [ ] Phase 4: alerts and SLA
- [ ] Phase 5: dashboard, Institution 360, reports, admin
- [ ] Phase 6: polish
