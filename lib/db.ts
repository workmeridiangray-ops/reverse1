import pg from "pg";
import { env } from "./env";
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1083, (v) => v.slice(0, 5));
const g = globalThis as unknown as { __pool?: pg.Pool };
export function pool(): pg.Pool {
  g.__pool ??= new pg.Pool({ connectionString: env.databaseUrl, max: Number(process.env.DB_POOL_MAX ?? 10), idleTimeoutMillis: 30_000, statement_timeout: 30_000, application_name: "campusrun" });
  return g.__pool;
}
/** What a transaction may see; applied with set_config so Postgres RLS enforces it. */
export interface DbCtx { userId?: string; tenantId?: string; platform?: boolean; system?: boolean; readOnly?: boolean; campusIds?: string[] }
export class Tx {
  constructor(private c: pg.PoolClient) {}
  async q<T extends object = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> { return (await this.c.query(sql, params)).rows as T[]; }
  async one<T extends object = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> { const r = await this.q<T>(sql, params); if (r.length !== 1) throw new Error(`expected one row, got ${r.length}`); return r[0]!; }
  async maybe<T extends object = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> { return (await this.q<T>(sql, params))[0] ?? null; }
  async exec(sql: string, params: unknown[] = []): Promise<number> { return (await this.c.query(sql, params)).rowCount ?? 0; }
}
export async function run<T>(ctx: DbCtx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query(ctx.readOnly ? "begin read only" : "begin");
    await c.query(`select set_config('app.tenant_id',$1,true), set_config('app.user_id',$2,true), set_config('app.platform',$3,true), set_config('app.system',$4,true), set_config('app.campus_ids',$5,true), set_config('timezone','Asia/Kolkata',true)`,
      [ctx.tenantId ?? "", ctx.userId ?? "", ctx.platform ? "on" : "", ctx.system ? "on" : "", (ctx.campusIds ?? []).join(",")]);
    const out = await fn(new Tx(c)); await c.query("commit"); return out;
  } catch (e) { await c.query("rollback").catch(() => undefined); throw e; } finally { c.release(); }
}
/** Narrow the current transaction to one tenant (used when system code must write tenant-scoped rows, e.g. provisioning). */
export async function enterTenant(tx: Tx, tenantId: string) { await tx.exec("select set_config('app.tenant_id', $1, true)", [tenantId]); }
/** Counting seats, beds or numbers must include every campus, even when the person acting may only see their own. Use only for counters, never to return records. */
export async function acrossCampuses<T>(tx: Tx, fn: () => Promise<T>): Promise<T> {
  const before = (await tx.one<{ v: string | null }>("select current_setting('app.campus_ids', true) as v")).v ?? ""; if (!before) return fn();
  await tx.exec("select set_config('app.campus_ids', '', true)"); const out = await fn(); // on failure the whole transaction rolls back, and the setting with it
  await tx.exec("select set_config('app.campus_ids', $1, true)", [before]); return out;
}
export const asSystem = <T>(fn: (tx: Tx) => Promise<T>) => run({ system: true }, fn);
export const asPlatform = <T>(userId: string, fn: (tx: Tx) => Promise<T>) => run({ platform: true, userId }, fn);
export const PG = { unique: "23505", fk: "23503", check: "23514", exclusion: "23P01", notNull: "23502", serialization: "40001", deadlock: "40P01", forbidden: "42501" };
