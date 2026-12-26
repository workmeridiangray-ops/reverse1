/* OPERATOR TOOL: permanently deletes a CLOSED workspace after its 30-day retention window.
   Runs as the schema OWNER (MIGRATE_DATABASE_URL), never from the web app, because append-only/locked tables are protected by triggers.
   usage: npx tsx scripts/purge-tenant.ts <slug>            delete (refuses unless closed and past purge_after)
          npx tsx scripts/purge-tenant.ts --retry-failed     retry file deletion for failed jobs
   Every attempt is written to deletion_jobs, which platform staff see in /admin/deletions. Take a backup first (scripts/backup.sh). */
import pg from "pg"; import { rm } from "node:fs/promises"; import { join } from "node:path";
const url = process.env.MIGRATE_DATABASE_URL; if (!url) { console.error("MIGRATE_DATABASE_URL is required (owner role)."); process.exit(2); }
const UPLOAD = process.env.UPLOAD_DIR ?? "./uploads"; const arg = process.argv[2];
const db = new pg.Client({ connectionString: url });
async function removeFiles(tenantId: string) { await rm(join(UPLOAD, tenantId), { recursive: true, force: true }); }
async function purge(slug: string) {
  const t = (await db.query("select id, status, purge_after from tenants where slug=$1", [slug])).rows[0]; if (!t) throw new Error(`No workspace "${slug}".`);
  if (t.status !== "closed") throw new Error("Workspace is not closed."); if (!t.purge_after || new Date(t.purge_after) > new Date()) throw new Error(`Retention window has not elapsed (purge after ${t.purge_after?.toISOString?.() ?? "unset"}).`);
  const job = (await db.query("insert into deletion_jobs(tenant_id, slug, status, attempts) values ($1,$2,'running',1) returning id", [t.id, slug])).rows[0].id; let rows = 0;
  try {
    await db.query("begin"); await db.query("set local session_replication_role = replica"); // owner/superuser: skip FK + append-only triggers for this transaction only
    const tabs = (await db.query("select c.table_name from information_schema.columns c join information_schema.tables x on x.table_name=c.table_name and x.table_schema=c.table_schema and x.table_type='BASE TABLE' where c.table_schema='public' and c.column_name='tenant_id' and c.table_name not in ('deletion_jobs')")).rows;
    for (const r of tabs) { const res = await db.query(`delete from "${r.table_name}" where tenant_id=$1`, [t.id]); rows += res.rowCount ?? 0; }
    await db.query("delete from tenants where id=$1", [t.id]); await db.query("commit");
  } catch (e) { await db.query("rollback").catch(() => 0); await db.query("update deletion_jobs set status='failed', last_error=$2, finished_at=now() where id=$1", [job, String((e as Error).message).slice(0, 500)]); throw e; }
  try { await removeFiles(t.id); await db.query("update deletion_jobs set status='done', rows_deleted=$2, finished_at=now() where id=$1", [job, rows]); }
  catch (e) { await db.query("update deletion_jobs set status='failed', rows_deleted=$2, last_error=$3, finished_at=now() where id=$1", [job, rows, "Database rows deleted; file removal failed: " + String((e as Error).message).slice(0, 400)]); throw e; }
  console.log(`Purged ${slug}: ${rows} rows deleted, uploads removed.`);
}
async function retry() { const j = (await db.query("select id, tenant_id from deletion_jobs where status='failed'")).rows; for (const x of j) { try { await removeFiles(x.tenant_id); await db.query("update deletion_jobs set status='done', attempts=attempts+1, last_error=null, finished_at=now() where id=$1", [x.id]); console.log("retried ok", x.tenant_id); } catch (e) { await db.query("update deletion_jobs set attempts=attempts+1, last_error=$2 where id=$1", [x.id, String((e as Error).message).slice(0, 400)]); console.error("still failing", x.tenant_id); } } }
await db.connect();
try { if (arg === "--retry-failed") await retry(); else if (arg) await purge(arg); else { console.error("usage: purge-tenant.ts <slug> | --retry-failed"); process.exitCode = 2; } } catch (e) { console.error("FAILED:", (e as Error).message); process.exitCode = 1; } finally { await db.end(); }
