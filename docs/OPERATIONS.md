# Operations

## Monitoring
* **Liveness/readiness:** `GET /api/health` (200 + `db:"up"`; 503 if the database is unreachable). It also reports `deadJobs` — alert if > 0.
* **Logs:** structured-enough stdout. Unhandled errors log `[unhandled]` with a stack; forbidden DB operations log `[forbidden]`. Ship stdout to your log service; access logs come from your proxy.
* **Platform console:** `/admin/jobs` (failed/dead jobs, safe retry), `/admin/payments` (failed/disputed with provider references), `/admin/audit`.

## Background jobs
Emails, outbound webhooks and subscription renewals run through a Postgres queue with deduplication, `SKIP LOCKED` claiming, exponential back-off (30 s → 1 h) and a max-attempts limit, after which a job becomes `dead` (visible to platform *tech* staff, retry is one click and idempotent). Renewals: schedule once with `insert into jobs(kind) values ('billing.renewals')` after first deploy; the job re-enqueues itself daily.

## Backups and restore
```bash
MIGRATE_DATABASE_URL=… UPLOAD_DIR=/var/data/uploads scripts/backup.sh /backups        # db-<stamp>.dump + uploads-<stamp>.tgz + checksums
TARGET_DATABASE_URL=…/emptydb UPLOAD_DIR=/var/data/uploads scripts/restore.sh /backups/db-<stamp>.dump /backups/uploads-<stamp>.tgz
```
Schedule `backup.sh` at least daily, copy off-host, and keep managed-Postgres PITR on. **Restore drill (done once in authoring, repeat quarterly):** restore into an empty database, then confirm: row counts of `tenants, students, fee_ledger, audit_log, results` match the source; sign in as a demo user; open a student, a fee account and a transcript; confirm `/api/health`. The authoring-time drill matched counts exactly (35/103/94/311/6).
Recovery objectives are **yours to set**; with daily dumps RPO ≤ 24 h, plus PITR if enabled.

## Retention and closure
Audit logs, the fee ledger and result history are append-only (database triggers) and are never deleted by the application. Closing a workspace (Settings → Close workspace, owner only) ends access and starts a **30-day retention window**; platform support can reopen it (Admin → Closures). After the window an operator permanently deletes it:

```bash
scripts/backup.sh                    # always take a backup first
MIGRATE_DATABASE_URL=… UPLOAD_DIR=… npx tsx scripts/purge-tenant.ts <slug>
npx tsx scripts/purge-tenant.ts --retry-failed   # retry file removal for failed jobs
```

The script runs as the schema owner (it must bypass the append-only triggers), refuses unless the workspace is closed and past its window, deletes every tenant row and the upload folder, and records each attempt in `deletion_jobs` (visible, with failures, at Admin → Closures). Global user accounts are not deleted. The tenant export is NDJSON without secrets and without file contents; copy `UPLOAD_DIR/<tenant id>` separately if the institution needs its files.

## Incident ownership (suggested)
| Event | Owner | First action |
|---|---|---|
| Site down / health 503 | Platform tech | Check DB, then the web process, then the last deploy; roll back the app. |
| Payment webhook failures | Platform billing | `/admin/payments`, Razorpay dashboard → resend events (processing is idempotent). |
| Suspected cross-tenant access | Platform owner | Suspend affected workspaces; preserve DB and logs; run `tests/db/isolation.test.ts` against production schema. |
| Dead jobs | Platform tech | `/admin/jobs` → read the error → fix → Retry. |

## Security checklist before go-live
Rotate every default (`APP_SECRET`, `JOBS_SECRET`, DB passwords); run behind TLS; restrict the DB to the app network; enable DB backups; configure Razorpay webhook secret; verify Brevo sender domain (SPF/DKIM); add a malware scanner for uploads (currently: extension+content check, executable and EICAR rejection only); have counsel approve `/legal/*` (shipped as clearly-marked drafts); get an independent penetration test.
