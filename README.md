# CampusRun — College & University ERP (multi-institution SaaS)

Admissions → programmes & regulations → registration → timetable & attendance → marks, moderation, publication, revaluation, transcripts → student fees → platform subscriptions, with a super-admin console. Each institution is an isolated workspace.

> The earlier **Tendwell** clinic app that lived in this repository is preserved unchanged in [`clinic/`](clinic/).
> **Read [`docs/SCOPE_COVERAGE.md`](docs/SCOPE_COVERAGE.md) first**: it states exactly what is built and verified, what is partial, and what is not built.

## Stack
Next.js 15 (App Router, server actions) · React 19 · Tailwind · PostgreSQL 16 (plain `pg`, no ORM) · Razorpay (INR) · Brevo (email). Node 22.

## How tenant isolation works (the important part)
* Every tenant table has `tenant_id`; **forced row-level security** (`db/rls.sql`, re-applied on every migration) filters by `app.tenant_id`, set per transaction by `lib/db.ts`.
* The app connects as `campusrun_app` — not a superuser, no `BYPASSRLS`. Child rows reference parents by `(id, tenant_id)` composite keys, so a row can't point at another tenant even if code is wrong.
* A test asserts every table with a `tenant_id` has forced RLS (`tests/db/isolation.test.ts`); browser tests probe guessed ids and file URLs from a second institution.
* Authorisation is checked again on the server for every action (`lib/action.ts`), and sessions/memberships are re-read from the database on every request, so suspending someone takes effect immediately.

## Run it locally
```bash
npm ci
# Postgres 14+ with an owner role (superuser or db owner). Example:
createdb campusrun
export MIGRATE_DATABASE_URL=postgresql://owner:pw@127.0.0.1:5432/campusrun
export APP_DB_PASSWORD=app DATABASE_URL=postgresql://campusrun_app:app@127.0.0.1:5432/campusrun
npm run db:migrate                       # creates role campusrun_app, schema, RLS, grants
PLATFORM_OWNER_EMAIL=you@x.com PLATFORM_OWNER_PASSWORD='at-least-12-chars' npm run db:bootstrap   # plans + first platform owner
npm run dev                              # http://localhost:3000   (dev defaults: log mailer, payment simulator)
npm run db:seed-demo                     # OPTIONAL demo data (refuses in production)
```
Demo logins (password `Demo-Pass-123`): `owner@`, `registrar@`, `admissions@`, `faculty@`, `exam_controller@`, `controller2@`, `finance@`, `student1@…student4@` + `demo-university.test`.

## Tests
```bash
npm run typecheck
npm test                    # 249 tests: business rules and database. tests/db/rules-*.test.ts run the real server actions against PostgreSQL (only the signed-in user is faked)
# Browser journeys need the app running with APP_ENV=staging (see scripts/dev-server.sh):
npm run build && scripts/dev-server.sh &
node tests/e2e/auth.mjs     # sign-up → verify → sign-in → reset → sign-out           (15 steps)
node tests/e2e/core.mjs     # admissions → registration → teaching → results → fees → isolation (36 steps)
node tests/e2e/platform.mjs # billing, webhooks, read-only, suspension, closures, admin, jobs   (16 steps)
node tests/e2e/modules.mjs  # public application, reports, API keys + isolation, support access, guardians, documents (13 steps)
node tests/e2e/workspace.mjs # branding, dark mode, sample data, export, closure + purge, saved views, bulk actions (13 steps)
node tests/e2e/review.mjs   # notices, teaching plan, access changes, exam applications, seating, past results, transfer, logo (11 steps)
node tests/e2e/a11y.mjs     # axe WCAG 2 A/AA + no horizontal overflow: desktop, 375px phone, dark (195 checks; A11Y_VIEW=phone runs one)
# The suites use separate workspaces and can run side by side.
```
CI (`.github/workflows/ci.yml`) runs all of the above against a Postgres service.

## Deploy / operate
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) · [`docs/OPERATIONS.md`](docs/OPERATIONS.md) (health, jobs, backup/restore, incidents) · [`docs/ADMIN_GUIDE.md`](docs/ADMIN_GUIDE.md) (institution and platform administrators). Configuration reference: [`.env.example`](.env.example).

## Layout
```
app/(site)         public site, sign-up, sign-in, recovery, invitations
app/(account)      workspace chooser, account security
app/(app)/app      institution workspace (staff and student portal)
app/admin          platform super-admin
lib/rules          pure business rules (grades, GPA, eligibility, billing, money) with unit tests
lib/*-actions.ts   server actions (permission check → validation → transaction → audit)
db/migrations      schema;  db/rls.sql  row-level security;  scripts/  migrate, bootstrap, seed, worker, backup, restore
tests/db, tests/e2e
clinic/            the earlier Tendwell clinic app (untouched)
```
