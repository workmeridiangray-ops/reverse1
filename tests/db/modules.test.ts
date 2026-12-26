import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asSystem, enterTenant, pool, run } from "@/lib/db";
import { createHash } from "node:crypto";
import { parseCsv, assertPublicUrl, hashKey } from "@/lib/data-core";
import { toCsv } from "@/lib/reports";

const U = String(Date.now()); let A = "", B = "", roomA = "";
async function mk(tag: string) { return asSystem(async (tx) => (await tx.one<{ id: string }>("insert into tenants(slug, name) values ($1,$2) returning id", [`mod-${tag}-${U}`, `Mod ${tag}`])).id); }
beforeAll(async () => {
  A = await mk("a"); B = await mk("b");
  roomA = await asSystem(async (tx) => { await enterTenant(tx, A); const c = await tx.one<{ id: string }>("insert into campuses(tenant_id, code, name) values ($1,'MAIN','Main') returning id", [A]); return (await tx.one<{ id: string }>("insert into rooms(tenant_id, campus_id, code, name, capacity) values ($1,$2,'R1','Room 1',50) returning id", [A, c.id])).id; });
});
afterAll(async () => { await pool().end(); });

describe("room bookings", () => {
  it("rejects overlapping bookings for the same room and allows adjacent ones", async () => {
    const ins = (s: string, e: string) => run({ tenantId: A }, (tx) => tx.exec("insert into room_bookings(tenant_id, room_id, title, on_date, starts, ends) values ($1,$2,'x','2030-01-10',$3,$4)", [A, roomA, s, e]));
    await ins("10:00", "11:00");
    await expect(ins("10:30", "11:30")).rejects.toMatchObject({ code: "23P01" });
    await expect(ins("11:00", "12:00")).resolves.toBeDefined();
  });
  it("another tenant cannot see the booking", async () => {
    const n = await run({ tenantId: B }, (tx) => tx.one<{ n: number }>("select count(*)::int n from room_bookings"));
    expect(n.n).toBe(0);
  });
});

describe("new tables are tenant-isolated", () => {
  it("platform_credits and student_documents have forced RLS", async () => {
    const r = await asSystem((tx) => tx.q<{ relname: string; f: boolean }>("select relname, relforcerowsecurity f from pg_class where relname in ('platform_credits','student_documents','room_bookings','library_loans','assignments','submissions','progression_decisions','placement_applications','import_row_errors','hostel_allocations')"));
    expect(r.length).toBe(10); expect(r.every((x) => x.f)).toBe(true);
  });
  it("a tenant cannot read another tenant's credits", async () => {
    await asSystem(async (tx) => { await enterTenant(tx, A); await tx.exec("insert into platform_credits(tenant_id, amount_minor, reason) values ($1,50000,'goodwill')", [A]); });
    const own = await run({ tenantId: A }, (tx) => tx.one<{ n: number }>("select count(*)::int n from platform_credits")); const other = await run({ tenantId: B }, (tx) => tx.one<{ n: number }>("select count(*)::int n from platform_credits"));
    expect(own.n).toBe(1); expect(other.n).toBe(0);
  });
  it("platform incident table is invisible to tenants", async () => {
    await asSystem((tx) => tx.exec("insert into platform_incidents(title, severity) values ('t','minor')"));
    await expect(run({ tenantId: A }, (tx) => tx.q("select * from platform_incidents"))).resolves.toEqual([]);
  });
});

describe("import/export helpers", () => {
  it("parses quoted CSV with commas, quotes and newlines", () => {
    const r = parseCsv('a,b\n"x, y","he said ""hi"""\n"l1\nl2",3\n');
    expect(r).toEqual([["a", "b"], ["x, y", 'he said "hi"'], ["l1\nl2", "3"]]);
  });
  it("neutralises spreadsheet formula injection in exports", () => {
    const csv = toCsv([{ k: "n", label: "name" }], [{ n: "=HYPERLINK(\"http://evil\")" }, { n: "+1" }, { n: "-1" }, { n: "@x" }, { n: "fine" }]);
    const lines = csv.trim().split("\r\n").slice(1); expect(lines.length).toBe(5); for (const line of lines.slice(0, 4)) expect(line.replace(/^"/, "")).toMatch(/^\'/);
  });
  it("API keys are stored only as a sha-256 hash", () => {
    expect(hashKey("crk_secret")).toBe(createHash("sha256").update("crk_secret").digest("hex"));
  });
  it("webhook URLs: private/metadata addresses and non-http schemes are blocked", async () => {
    process.env.WEBHOOK_BLOCK_PRIVATE = "1";
    await expect(assertPublicUrl("ftp://example.com/h")).rejects.toThrow();
    await expect(assertPublicUrl("https://127.0.0.1/h")).rejects.toThrow();
    await expect(assertPublicUrl("https://169.254.169.254/latest")).rejects.toThrow();
    await expect(assertPublicUrl("https://10.0.0.5/h")).rejects.toThrow();
  });
});

describe("workspace lifecycle tables", () => {
  it("saved_views, recent_items and deletion_jobs have forced RLS", async () => {
    const r = await asSystem((tx) => tx.q<{ relname: string; f: boolean }>("select relname, relforcerowsecurity f from pg_class where relname in ('saved_views','recent_items','deletion_jobs')"));
    expect(r.length).toBe(3); expect(r.every((x) => x.f)).toBe(true);
  });
  it("a tenant cannot see deletion jobs (platform-only)", async () => {
    await asSystem((tx) => tx.exec("insert into deletion_jobs(tenant_id, slug) values ($1,'x')", [A]));
    await expect(run({ tenantId: A }, (tx) => tx.q("select * from deletion_jobs"))).resolves.toEqual([]);
  });
  it("brand colour column only accepts #RRGGBB", async () => {
    await expect(asSystem((tx) => tx.exec("update tenants set brand_color='red; }' where id=$1", [A]))).rejects.toMatchObject({ code: "23514" });
    await expect(asSystem((tx) => tx.exec("update tenants set brand_color='#1F4E3D' where id=$1", [A]))).resolves.toBeDefined();
  });
  it("recent_items only accepts in-app links", async () => {
    const u = await asSystem(async (tx) => (await tx.one<{ id: string }>("insert into users(email, full_name, password_hash) values ($1,'R','x') returning id", [`rec-${U}@x.test`])).id);
    await expect(run({ tenantId: A }, (tx) => tx.exec("insert into recent_items(tenant_id, user_id, href, label) values ($1,$2,'https://evil.example','x')", [A, u]))).rejects.toMatchObject({ code: "23514" });
  });
});
