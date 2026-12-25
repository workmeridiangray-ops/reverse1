# Operations runbook

## Deploy
- **Container:** `docker build --build-arg NEXT_PUBLIC_SUPABASE_URL=… --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=… -t berp .` then run with the server-only variables below. The image runs as a non-root user and exposes port 3000 with a health check on `/api/health`.
- **Variables:** required `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Server-only: `SUPABASE_SERVICE_ROLE_KEY` (payment webhook, API, webhook worker), `CRON_SECRET` (16+ chars), `APP_URL`, `BREVO_API_KEY` + `EMAIL_FROM` (email), `RAZORPAY_*` (see LAUNCH.md). Never prefix a secret with `NEXT_PUBLIC_`.
- **Order of a release:** (1) `supabase db push` for new migrations — they are additive and idempotent per file; (2) deploy the app; (3) watch `/api/health` and the error rate for 10 minutes.
- **Rollback:** redeploy the previous image. Migrations are forward-only; a release that adds a migration must stay compatible with the previous image for one release (add columns/tables first, remove in a later release). To undo data changes use the in-app reversals, never direct SQL on ledger tables (they are append-only by design).

## Health and monitoring
- `/api/health` returns 200 only when configuration is complete and the database answers (503 otherwise, with no secrets). Point your uptime monitor at it (1-minute interval) and alert after 2 failures.
- Watch: 5xx rate, p95 latency, Supabase CPU / connections / disk, webhook worker (`webhook_deliveries` with status `pending` older than 15 minutes, or any `dead`), failed payment events (`subscription_events.kind = 'payment_failed'`).
- Useful queries (run as the database owner): oldest pending webhook `select min(created_at) from webhook_deliveries where status='pending'`; tenants past due `select name, past_due_since from tenants where status='past_due'`.

## Backups and restore
- Enable Supabase Point-in-Time Recovery (paid plan). Also schedule a nightly logical dump to storage you control: `pg_dump --format=custom "$DATABASE_URL" > berp-$(date +%F).dump`, keep 30 days, encrypt at rest.
- **Test a restore before launch and every quarter:** create a scratch project, `pg_restore --no-owner` the latest dump, run `select count(*) from journal_entries` and the trial-balance check below, and confirm totals match production.
- Ledger integrity check (should return no rows): `select entry_id from journal_lines group by entry_id having sum(debit_paise) <> sum(credit_paise);`
- Stock integrity check (should return no rows): `select item_id, warehouse_id from stock_levels where on_hand < reserved;`

## Incidents
- **Owner on call:** name one person and a backup. First response within 30 minutes for data-affecting issues.
- **Suspected data exposure:** suspend the affected workspace (Platform admin → status → suspended with a note), rotate `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET`, revoke API keys for the workspace, preserve `audit_log` and provider logs, then notify affected customers as your policy and law require.
- **Payment provider outage:** workspaces keep working; failed renewals start a 7-day grace period automatically, so no manual action is needed unless the outage exceeds it.
- **Webhook backlog:** the worker retries with backoff for 8 attempts; customers can retry dead deliveries from Settings.

## Data lifecycle
- Closure: the owner exports everything and closes the workspace in Settings (read-only at once, 30 days to change their mind) → keep for the retention period you publish → delete. Posted ledgers are append-only, so deletion is an operator task done with a reviewed script, not a button.
- Personal data: employee records are visible only to owners/managers; the audit log stores field names, not values.

## Security notes
- Platform staff have one of three duties (owner, billing, support). Support sees record counts and errors only, only while the customer allows it, and each look is written to the customer's audit trail.
- Tenant isolation is enforced by row-level security on every table; the service-role key bypasses it, so the three server routes that use it (`/api/v1`, `/api/webhooks/razorpay`, `/api/cron/webhooks`) filter by tenant explicitly and are covered by tests.
- Headers: CSP (same-origin only), HSTS, no framing, no referrer, locked-down permissions. `'unsafe-inline'` for scripts/styles is required by the Next.js runtime without a nonce pipeline; moving to nonces is a future hardening step.
- Outbound webhooks refuse private/loopback/link-local targets and pin the validated IP for the connection.
