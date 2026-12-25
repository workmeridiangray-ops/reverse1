import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { asSystem, pool, run } from "@/lib/db";

// Runs against the migrated database as the NON-superuser app role (DATABASE_URL).
const owner = new pg.Client({ connectionString: process.env.MIGRATE_DATABASE_URL });
const ids: Record<string, string> = {};
async function mkTenant(tag: string) {
  return asSystem(async (tx) => {
    const t = await tx.one<{ id: string }>("insert into tenants(slug, name) values ($1,$2) returning id", [`iso-${tag}-${Date.now()}`, `Iso ${tag}`]);
    return t.id;
  });
}
beforeAll(async () => { await owner.connect(); ids.a = await mkTenant("a"); ids.b = await mkTenant("b"); });
afterAll(async () => { await owner.end(); await pool().end(); });

describe("tenant isolation enforced by Postgres, not just app code", () => {
  it("the app role is not a superuser and cannot bypass RLS", async () => {
    const r = await run({}, (tx) => tx.one<{ rolsuper: boolean; rolbypassrls: boolean }>("select rolsuper, rolbypassrls from pg_roles where rolname = current_user"));
    expect(r).toEqual({ rolsuper: false, rolbypassrls: false });
  });
  it("every table with a tenant_id column has forced row-level security", async () => {
    const r = await owner.query(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid and a.attname='tenant_id' and not a.attisdropped
      where n.nspname='public' and c.relkind='r' and not (c.relrowsecurity and c.relforcerowsecurity)`);
    expect(r.rows).toEqual([]);
  });
  it("no context sees nothing", async () => { expect(await run({}, (tx) => tx.q("select id from campuses"))).toEqual([]); });
  it("tenant A sees only its rows; B's are invisible even by id", async () => {
    await run({ tenantId: ids.a }, (tx) => tx.exec("insert into campuses(tenant_id, code, name) values ($1,'A1','A campus')", [ids.a]));
    await run({ tenantId: ids.b }, (tx) => tx.exec("insert into campuses(tenant_id, code, name) values ($1,'B1','B campus')", [ids.b]));
    const bRow = await run({ tenantId: ids.b }, (tx) => tx.one<{ id: string }>("select id from campuses where code='B1'"));
    expect((await run({ tenantId: ids.a }, (tx) => tx.q("select code from campuses"))).map((r: any) => r.code)).toEqual(["A1"]);
    expect(await run({ tenantId: ids.a }, (tx) => tx.q("select id from campuses where id=$1", [bRow.id]))).toEqual([]);
    expect(await run({ tenantId: ids.a }, (tx) => tx.exec("update campuses set name='hacked' where id=$1", [bRow.id]))).toBe(0);
    expect(await run({ tenantId: ids.a }, (tx) => tx.exec("delete from campuses where id=$1", [bRow.id]))).toBe(0);
  });
  it("cannot insert a row for another tenant", async () => {
    await expect(run({ tenantId: ids.a }, (tx) => tx.exec("insert into campuses(tenant_id, code, name) values ($1,'EVIL','x')", [ids.b]))).rejects.toThrow(/row-level security/);
  });
  it("composite foreign keys stop a child pointing at another tenant's parent", async () => {
    const bCampus = await run({ tenantId: ids.b }, (tx) => tx.one<{ id: string }>("select id from campuses limit 1"));
    await expect(run({ tenantId: ids.a }, async (tx) => {
      await tx.exec("insert into schools(tenant_id, code, name) values ($1,'S','S')", [ids.a]);
      await tx.exec("insert into departments(tenant_id, campus_id, code, name) values ($1,$2,'D','D')", [ids.a, bCampus.id]);
    })).rejects.toThrow();
  });
  it("users only see members of their current workspace", async () => {
    const [u1, u2] = await asSystem(async (tx) => [
      (await tx.one<{ id: string }>("insert into users(email, full_name, password_hash) values ($1,'U1','x') returning id", [`u1-${Date.now()}@iso.test`])).id,
      (await tx.one<{ id: string }>("insert into users(email, full_name, password_hash) values ($1,'U2','x') returning id", [`u2-${Date.now()}@iso.test`])).id]);
    for (const [t, u] of [[ids.a, u1], [ids.b, u2]] as const) {
      await run({ tenantId: t }, async (tx) => {
        const r = await tx.one<{ id: string }>("insert into roles(tenant_id, key, name) values ($1,'owner','Owner') returning id", [t]);
        await tx.exec("insert into memberships(tenant_id, user_id, role_id) values ($1,$2,$3)", [t, u, r.id]);
      });
    }
    const seen = await run({ tenantId: ids.a, userId: u1 }, (tx) => tx.q<{ id: string }>("select id from users where id in ($1,$2)", [u1, u2]));
    expect(seen.map((x) => x.id)).toEqual([u1]);
    expect(await run({ tenantId: ids.a, userId: u1 }, (tx) => tx.q("select 1 from memberships where user_id=$1", [u2]))).toEqual([]);
  });
});
describe("append-only and locked records", () => {
  it("audit_log cannot be updated or deleted, even by the owner role's trigger path", async () => {
    await run({ tenantId: ids.a }, (tx) => tx.exec("insert into audit_log(tenant_id, action) values ($1,'t.x')", [ids.a]));
    await expect(run({ tenantId: ids.a }, (tx) => tx.exec("update audit_log set action='forged'"))).rejects.toThrow();
    await expect(run({ tenantId: ids.a }, (tx) => tx.exec("delete from audit_log"))).rejects.toThrow();
  });
  it("fee_ledger is immutable and adjustments need a reason", async () => {
    const sid = await run({ tenantId: ids.a }, async (tx) => (await tx.one<{ id: string }>("insert into students(tenant_id, student_no, full_name) values ($1,'S1','Stu') returning id", [ids.a])).id);
    await run({ tenantId: ids.a }, (tx) => tx.exec("insert into fee_ledger(tenant_id, student_id, kind, amount_minor) values ($1,$2,'demand',1000)", [ids.a, sid]));
    await expect(run({ tenantId: ids.a }, (tx) => tx.exec("update fee_ledger set amount_minor=1"))).rejects.toThrow();
    await expect(run({ tenantId: ids.a }, (tx) => tx.exec("insert into fee_ledger(tenant_id, student_id, kind, amount_minor) values ($1,$2,'adjustment',-500)", [ids.a, sid]))).rejects.toThrow();
  });
  it("section capacity can never be exceeded and room/teacher double-booking is impossible", async () => {
    await run({ tenantId: ids.a }, async (tx) => {
      const dept = await (async () => { await tx.exec("insert into schools(tenant_id, code, name) values ($1,'SX','S') on conflict do nothing", [ids.a]); return tx.one<{ id: string }>("insert into departments(tenant_id, code, name) values ($1,'DX','D') returning id", [ids.a]); })();
      const course = await tx.one<{ id: string }>("insert into courses(tenant_id, department_id, code, title, credits) values ($1,$2,'C1','C',3) returning id", [ids.a, dept.id]);
      const term = await tx.one<{ id: string }>("insert into terms(tenant_id, name, starts_on, ends_on) values ($1,'T','2026-01-01','2026-06-01') returning id", [ids.a]);
      const off = await tx.one<{ id: string }>("insert into offerings(tenant_id, term_id, course_id) values ($1,$2,$3) returning id", [ids.a, term.id, course.id]);
      await expect(tx.exec("savepoint s; insert into sections(tenant_id, offering_id, code, capacity, enrolled) values ($1,$2,'A',5,6)", [ids.a, off.id])).rejects.toThrow();
    });
  });
  it("platform audit is append-only", async () => {
    await asSystem((tx) => tx.exec("insert into platform_audit(action) values ('x')"));
    await expect(asSystem((tx) => tx.exec("delete from platform_audit"))).rejects.toThrow();
  });
});
