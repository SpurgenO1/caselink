# Working on CaseLink

Read the blueprint ("CaseLink – Prototype Blueprint") first. This file covers how we work together on the code.

## First-time setup

1. Install **Node 22 or newer** (see `.nvmrc`) and **PostgreSQL 15+**. The `pg_trgm` extension ships with the standard installer.
2. Clone and install:

   ```sh
   git clone https://github.com/SpurgenO1/caselink.git
   cd caselink
   npm install
   cp .env.example .env
   ```

3. Create an empty database (for example `caselink`) and put its URL in `.env` as both `DATABASE_URL` and `DIRECT_URL`. Set `AUTH_SECRET` and `DEMO_PASSWORD` to any values you like. Leave the Supabase values empty to use local sign-in.
4. Run:

   ```sh
   npm run db:migrate
   npm run seed
   npm run dev
   ```

5. Open http://localhost:3000 and use a "Sign in as …" card.

**No Postgres password handy (Windows)?** Run a private Postgres just for CaseLink, inside the project folder. `.localdb/` is git-ignored.

```sh
"C:\Program Files\PostgreSQL\18\bin\initdb.exe" -D .localdb -U postgres --auth=trust -E UTF8 --locale=C
"C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D .localdb -o "-p 5434" -l .localdb/server.log start
"C:\Program Files\PostgreSQL\18\bin\createdb.exe" -h localhost -p 5434 -U postgres caselink
```

Then use `postgresql://postgres@localhost:5434/caselink` in `.env`. After a reboot, run only the `pg_ctl … start` line.

## Daily flow

- `main` must always run. Never push straight to `main`.
- Branch per task: `feat/matching-inbox`, `fix/case-list-paging`, …
- Before opening a pull request, run:

  ```sh
  npm run typecheck && npm run lint && npm test
  ```

- If you touched anything the demo uses, also run `npm run rehearse` with the app running.
- Open a pull request and ask one teammate to review. Squash-merge.
- Pulled someone's branch that adds a migration? Stop `npm run dev`, then run `npm run db:migrate` (or `npm run seed` to reset demo data), then start it again.

## Windows gotchas

- `npx prisma generate` fails with `EPERM … query_engine-windows.dll.node`: a running `npm run dev` is holding the file. Stop it (check Task Manager for leftover `node.exe`), generate, then start again.
- Don't run `npm run build` while `npm run dev` is running. They share `.next/`. If the dev server starts returning 500, stop it, delete `.next`, and start it again.
- The build warns that `@supabase/realtime-js` uses a Node.js API in the Edge Runtime. This is expected: the middleware only uses Supabase auth, not realtime.
- Hindi or other non-Latin text sent with `curl -d` from Git Bash can arrive garbled. Put the body in a UTF-8 file and use `--data-binary @file.json`.

## Changing the database

1. Edit `prisma/schema.prisma`.
2. Run `npx prisma migrate dev --name short_description`. This creates a new folder in `prisma/migrations/`.
3. Commit the schema and the migration folder together.
4. Never edit a migration that is already on `main`. Add a new one.

## Rules the code must follow

These come from the blueprint's ground rules. Reviewers check them.

| Rule | In practice |
| --- | --- |
| Officers decide, the system suggests | Nothing links, merges, transfers, closes or disposes on its own. Every suggestion has Confirm / Not related. |
| Every flag explains itself | Store the reasons (`suggestions.reasons`) and show them on the card, not in a tooltip. |
| Nothing is lost | No hard deletes. Use status changes. |
| Every action is traceable | Every write calls `logEvent()` inside the same transaction. |
| No hard-coded rules | Thresholds, weights, keywords and SLA days come from `settings` / `sla_rules`. Defaults live in `lib/schemas/settings.ts`. |
| One clock | Use `now()` from `lib/clock.ts`, never `new Date()` for the current time. |
| One door for status | Only `lib/services/cases.ts` changes `cases.status`. Allowed moves are in `lib/schemas/lifecycle.ts`. |
| Browser never talks to the database | Screens call `/api/v1/*` through `api()` in `lib/api-client.ts`. Only routes and services use Prisma. |
| One feature, one folder | Same name in `app/(app)/`, `app/api/v1/` and `lib/services/`. |
| Shared types live in `lib/schemas` | Zod schemas are used by both the form and the route. |
| Fictional data only | No real AICTE institutions or people in seeds, tests or screenshots. |

## Where things go

```
app/(app)/<feature>/        screens (client components fetch with TanStack Query)
app/api/v1/<feature>/       route handlers: requireUser → Zod → one service call
lib/services/<feature>.ts   business logic + Prisma + logEvent, in one transaction
lib/engines/                matching, coordination, sla, audit (pure logic where possible)
lib/schemas/                Zod schemas, enums, lifecycle, settings defaults
components/<feature>/       pieces used by one feature; components/ui for shared primitives
tests/                      vitest unit tests (npm test)
```

A route looks like this:

```ts
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const input = await parseBody(req, SomeInput); // Zod; 400 with field errors on failure
  return someService(user, id, input);           // returns { data } to the screen
});
```

Errors: throw `errors.forbidden()`, `errors.notFound()`, `errors.badRequest(msg, fields)` or `errors.conflict(code, msg)` from `lib/api.ts`. The wrapper turns them into the standard response shape.

## Design

Use the tokens in `app/globals.css` (`bg-accent`, `text-muted`, `bg-pending-bg`…), not raw hex values. Use one primary button per screen. Colour always comes with a word or icon. Show "Under process", never `UNDER_PROCESS`: use `statusLabel` and `flagLabel`.
