/* Applies db/migrations/*.sql with the OWNER connection, then db/rls.sql and grants. Idempotent. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
const url = process.env.MIGRATE_DATABASE_URL;
if (!url) { console.error("MIGRATE_DATABASE_URL is required"); process.exit(1); }
const APP_ROLE = "campusrun_app";
async function main() {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const root = join(process.cwd(), "db");
  try {
    await client.query("select pg_advisory_lock(727001)");
    await client.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    if ((await client.query("select 1 from pg_roles where rolname=$1", [APP_ROLE])).rowCount === 0) await client.query(`create role ${APP_ROLE} login nosuperuser nocreatedb nocreaterole nobypassrls`);
    if (process.env.APP_DB_PASSWORD) { const q = (await client.query("select quote_literal($1) as q", [process.env.APP_DB_PASSWORD])).rows[0].q; await client.query(`alter role ${APP_ROLE} with login password ${q}`); }
    const applied = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
    for (const f of readdirSync(join(root, "migrations")).filter((x) => x.endsWith(".sql")).sort()) {
      if (applied.has(f)) continue;
      process.stdout.write(`apply ${f} … `);
      try { await client.query("begin"); await client.query(readFileSync(join(root, "migrations", f), "utf8")); await client.query("insert into schema_migrations(name) values ($1)", [f]); await client.query("commit"); console.log("ok"); }
      catch (e) { await client.query("rollback"); console.log("FAILED"); throw e; }
    }
    await client.query(readFileSync(join(root, "rls.sql"), "utf8"));
    await client.query(`grant usage on schema public to ${APP_ROLE}; grant select, insert, update, delete on all tables in schema public to ${APP_ROLE}; grant usage, select on all sequences in schema public to ${APP_ROLE};
      revoke update, delete, truncate on audit_log, platform_audit, result_history, fee_ledger from ${APP_ROLE}; revoke all on schema_migrations from ${APP_ROLE};`);
    console.log("migrations complete");
  } finally { await client.query("select pg_advisory_unlock(727001)").catch(() => undefined); await client.end(); }
}
main().catch((e) => { console.error(e); process.exit(1); });
