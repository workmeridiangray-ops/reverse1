# Deployment

Any host that runs Node 22 + PostgreSQL 14+ works. The repository ships a `Dockerfile` (Next.js standalone), `docker-compose.yml` (db + migrate + web + worker) and a CI workflow. **The Dockerfile and compose file have not been built in the authoring environment (no Docker daemon was available); do a first build in staging before relying on them.** Everything else below was exercised against a real PostgreSQL and a production `next build`.

## 1. Prerequisites you must provide
| Item | Notes |
|---|---|
| PostgreSQL 14+ | An *owner* role (creates the schema) and a database. The app role `campusrun_app` is created by migrations. Managed Postgres (RDS, Cloud SQL, Neon, Render) is fine; enable automated backups + PITR. |
| Domain + TLS | Terminate TLS at your proxy/host. HSTS and a CSP are sent by the app. |
| Razorpay account | Key id/secret and a **webhook** to `https://<host>/api/webhooks/razorpay` (events: `payment.captured`, `payment.failed`, `refund.processed`; set the webhook secret). Use **test mode** keys in staging. |
| Brevo account | API key + a verified sender domain/address (`EMAIL_FROM_ADDRESS`). |
| Persistent disk or volume | For `UPLOAD_DIR` (user documents). Back it up with the database. |
| A scheduler **or** a worker process | Jobs (emails, webhooks, renewals) are drained by `npm run worker`, or call `POST /api/jobs/run` with `Authorization: Bearer $JOBS_SECRET` every minute. |

## 2. Configure
Copy `.env.example`, fill every value. Secrets belong in your host's secret store — never in git. `APP_SECRET` encrypts institutions' payment keys: **changing it makes stored keys unreadable**, so treat it as long-lived and back it up.

Production refuses to start with the payment simulator (`PAYMENT_MODE=test`) or log-only email. `APP_ENV=staging` re-allows them for staging only.

## 3. First release
```bash
npm ci && npm run build
npm run db:migrate          # idempotent; run on every deploy before starting the new version
PLATFORM_OWNER_EMAIL=… PLATFORM_OWNER_PASSWORD=… npm run db:bootstrap   # once; then remove the password from the environment
npm start                   # and: npm run worker   (or a cron calling /api/jobs/run)
```
**Review the launch plan prices** in `scripts/bootstrap-platform.ts` (placeholders: ₹14,999 / ₹39,999 / ₹89,999 per month) before first run; afterwards change prices by adding plan versions in the database (history is preserved; a platform UI for this is not built).

## 4. Verify the deployment
1. `GET /api/health` → `{"status":"ok","db":"up"}` (use it for the load-balancer check).
2. Sign up a throw-away institution; the verification email must arrive (check Brevo logs).
3. In Razorpay **test mode**: upgrade the plan, pay with a test card, see the invoice turn paid; trigger a failed payment and see the failure message. Confirm the webhook delivery shows 200 in Razorpay.
4. Sign in to `/admin` as the platform owner; suspend and reactivate the throw-away workspace.

## 5. Rollback
Application: redeploy the previous image/commit — migrations are additive and forward-only; do not roll the schema back. Data: restore per `docs/OPERATIONS.md`. Keep the previous build artefact for at least one release.

## 6. Scaling notes
Stateless web tier (scale horizontally); one Postgres primary; the worker is safe to run in many copies (`SKIP LOCKED`). Uploads on a shared volume or move `lib/files.ts` to object storage (not built). Set concurrent-session, storage and record limits per plan in `plan_versions`; load targets must be agreed against your launch volumes — **no load test has been run**.
