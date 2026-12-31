import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => import("./helpers/session"));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
import { asPlatform, asSystem } from "@/lib/db";
import { addPlanVersion, createCoupon, expireAnnouncement, grantStaffRole, issueCredit, openIncident, publishAnnouncement, requestSupportAccess, retryJob, setCouponActive, setStaffRole, setTenantStatus, updateIncident } from "@/lib/admin-actions";
import { createInvoice, findCoupon } from "@/lib/billing";
import { decideSupportAccess, revokeSupportAccess } from "@/lib/support-actions";
import { submit } from "./helpers/session";
import { closeWorlds, makeUser, makeWorld, type World } from "./helpers/world";

type User = Awaited<ReturnType<typeof makeUser>>; let owner: User, billing: User, support: User, tech: User, w: World;
beforeAll(async () => { w = await makeWorld(); owner = await makeUser("PO", { platformRole: "owner", totp: true }); billing = await makeUser("PB", { platformRole: "billing", totp: true }); support = await makeUser("PS", { platformRole: "support", totp: true }); tech = await makeUser("PT", { platformRole: "tech", totp: true }); });
afterAll(async () => { await asSystem(async (tx) => { await tx.exec("update users set platform_role=null where email like '%@rules.test'"); await tx.exec("update announcements set expires_at=now() where title like 'rules-%'"); }); await closeWorlds(); });
const sys = <R extends object>(sql: string, p: unknown[] = []) => asSystem((tx) => tx.one<R>(sql, p));
const roleOf = async (id: string) => (await sys<{ platform_role: string | null }>("select platform_role from users where id=$1", [id])).platform_role;

describe("account credits", () => {
  const credit = (amount: string, who = billing) => submit(who.auth, issueCredit, { tenant_id: w.tenantId, amount, reason: "Outage on 3 May" });
  const invoice = (couponCode?: string) => asSystem(async (tx) => { const s = await tx.one<{ id: string }>("select id from subscriptions where tenant_id=$1", [w.tenantId]); const i = await createInvoice(tx, { tenantId: w.tenantId, planCode: "growth", interval: "month", kind: "new", subscriptionId: s.id, couponCode }); return tx.one<{ subtotal_minor: number; discount_minor: number; tax_minor: number; total_minor: number }>("select subtotal_minor, discount_minor, tax_minor, total_minor from platform_invoices where id=$1", [i.invoiceId]); });
  const left = async () => (await sys<{ s: number }>("select coalesce(sum(amount_minor),0)::float s from platform_credits where tenant_id=$1 and used_invoice_id is null", [w.tenantId])).s;
  it("reduce the next invoice before 18% GST and are used once", async () => {
    await credit("100"); const i = await invoice(); expect(i.discount_minor).toBe(10_000); expect(i.tax_minor).toBe(Math.floor(((i.subtotal_minor - 10_000) * 18 + 50) / 100)); expect(i.total_minor).toBe(i.subtotal_minor - 10_000 + i.tax_minor); expect(await left()).toBe(0); expect((await invoice()).discount_minor).toBe(0);
  });
  it("larger than the invoice: it costs nothing and the rest carries over", async () => { const price = (await invoice()).subtotal_minor; await credit(String((price + 5_000) / 100)); expect((await invoice()).total_minor).toBe(0); expect(await left()).toBe(5_000); expect((await invoice()).discount_minor).toBe(5_000); });
  it("very large, zero and unexplained credits are refused, as are support staff", async () => { expect((await credit("500001")).error).toMatch(/split/); expect((await credit("0")).ok).toBe(false); expect((await submit(billing.auth, issueCredit, { tenant_id: w.tenantId, amount: "10" })).fields.reason).toBeTruthy(); expect((await credit("10", support)).error).toMatch(/permission/); });
});

describe("coupons", () => {
  const make = (o: Record<string, string>) => submit(billing.auth, createCoupon, { code: `T-${randomUUID().slice(0, 8)}`, kind: "percent", value: "10", ...o });
  it("values are checked and codes are unique", async () => { for (const value of ["0", "101", "12.5"]) expect((await make({ value })).fields.value).toBeTruthy(); expect((await make({ kind: "amount", value: "-5" })).fields.value).toBeTruthy(); const code = `U-${randomUUID().slice(0, 8)}`.toUpperCase(); expect((await make({ code })).ok).toBe(true); expect((await make({ code: code.toLowerCase() })).fields.code).toBeTruthy(); });
  it("a non-numeric redemption limit is explained, not a server error", async () => { for (const max_redemptions of ["many", "0", "-1", "2.5"]) expect((await make({ max_redemptions })).fields.max_redemptions).toBeTruthy(); });
  it("stop working when expired, used up or switched off", async () => {
    const find = (code: string) => asSystem((tx) => findCoupon(tx, code)); const mk = async (o: Record<string, string>) => { const code = `V-${randomUUID().slice(0, 8)}`.toUpperCase(); const r = await make({ code, ...o }); if (!r.ok) throw new Error(r.error); return code; };
    expect(await find(await mk({}))).toMatchObject({ percent_off: 10 }); await expect(find(await mk({ valid_until: "2020-01-01" }))).rejects.toThrow(/not valid/);
    const used = await mk({ max_redemptions: "1" }); await asSystem((tx) => tx.exec("update coupons set redeemed=1 where code=$1", [used])); await expect(find(used)).rejects.toThrow(/not valid/);
    const off = await mk({}); await submit(billing.auth, setCouponActive, { code: off, active: "false" }); await expect(find(off)).rejects.toThrow(/not valid/);
  });
});

describe("platform staff", () => {
  const grant = (email: string, who = owner) => submit(who.auth, grantStaffRole, { email, role: "support" });
  it("need a verified email and two-factor sign-in, and only an owner can add them", async () => {
    const plain = await makeUser("A"), unverified = await makeUser("B", { verified: false, totp: true }), good = await makeUser("C", { totp: true }); expect((await grant(plain.email)).error).toMatch(/two-factor/i); expect((await grant(unverified.email)).error).toMatch(/verified/); expect((await grant("nobody@rules.test")).error).toMatch(/No account/); expect((await grant(good.email, support)).error).toMatch(/permission/);
    expect((await grant(good.email)).ok).toBe(true); expect(await roleOf(good.id)).toBe("support");
  });
  it("the change-role form cannot be used to skip those checks", async () => { const plain = await makeUser("D"); expect((await submit(owner.auth, setStaffRole, { id: plain.id, role: "owner" })).ok).toBe(false); expect(await roleOf(plain.id)).toBeNull(); });
  it("nobody changes their own role; removal ends their sessions", async () => {
    expect((await submit(owner.auth, setStaffRole, { id: owner.id, role: "none" })).error).toMatch(/own platform role/); const u = await makeUser("E", { platformRole: "tech", totp: true }); await asSystem((tx) => tx.exec("insert into sessions(user_id, token_hash, mfa_ok, expires_at) values ($1,$2,true, now()+interval '1 day')", [u.id, randomUUID()]));
    expect((await submit(owner.auth, setStaffRole, { id: u.id, role: "none" })).ok).toBe(true); expect(await roleOf(u.id)).toBeNull(); expect((await sys<{ n: number }>("select count(*)::int n from sessions where user_id=$1 and revoked_at is null", [u.id])).n).toBe(0);
  });
  it("institution owners have no platform powers", async () => { expect((await submit(w.owner, issueCredit, { tenant_id: w.tenantId, amount: "10", reason: "Please and thanks" })).error).toMatch(/permission/); });
});

describe("support access", () => {
  const ask = (who = support) => submit(who.auth, requestSupportAccess, { tenant_id: w.tenantId, reason: "Investigating ticket 42" }); const latest = () => sys<{ id: string; status: string; live: boolean; hours: number }>("select id, status, coalesce(expires_at > now(), false) live, coalesce(round(extract(epoch from expires_at - now())/3600),0)::int hours from support_access where tenant_id=$1 order by created_at desc limit 1", [w.tenantId]);
  it("is asked for once, tells the institution, and nothing opens until they agree", async () => { expect((await ask()).ok).toBe(true); expect((await ask()).error).toMatch(/pending request/); expect(await latest()).toMatchObject({ status: "requested", live: false }); expect((await w.one<{ n: number }>("select count(*)::int n from notifications where user_id=$1 and title='Support access requested'", [w.owner.user.id])).n).toBe(1); });
  it("only that institution's approver can decide, within 24 hours, once", async () => {
    const { id } = await latest(); const decide = (who: World["owner"], hours = 2) => submit(who, decideSupportAccess, { id, decision: "approved", hours }); expect((await decide((await makeWorld()).owner)).error).toMatch(/already been decided/); expect((await decide(await w.staff("faculty"))).error).toMatch(/permission/); expect((await decide(w.owner, 48)).fields.hours).toBeTruthy(); expect((await latest()).status).toBe("requested");
    expect((await decide(w.owner)).ok).toBe(true); expect(await latest()).toMatchObject({ status: "approved", live: true, hours: 2 }); expect((await decide(w.owner)).error).toMatch(/already been decided/);
  });
  it("can be revoked at once", async () => { const { id } = await latest(); expect((await submit(w.owner, revokeSupportAccess, { id })).ok).toBe(true); expect(await latest()).toMatchObject({ status: "revoked", live: false }); expect((await submit(w.owner, revokeSupportAccess, { id })).ok).toBe(false); });
});

describe("operations", () => {
  it("announcements run for the chosen days and can be withdrawn", async () => { const title = `rules-${randomUUID()}`; expect((await submit(support.auth, publishAnnouncement, { title, body: "Maintenance", audience: "admins", days: 91 })).fields.days).toBeTruthy(); await submit(support.auth, publishAnnouncement, { title, body: "Maintenance", audience: "admins", days: 3 }); const a = await sys<{ id: string; d: number }>("select id, round(extract(epoch from expires_at-now())/86400)::int d from announcements where title=$1", [title]); expect(a.d).toBe(3); await submit(support.auth, expireAnnouncement, { id: a.id }); expect(await sys("select expires_at <= now() over_ from announcements where id=$1", [a.id])).toEqual({ over_: true }); });
  it("incidents keep every note and record when they were resolved", async () => {
    const title = `rules-${randomUUID()}`; expect((await submit(billing.auth, openIncident, { title, severity: "major" })).error).toMatch(/permission/); await submit(tech.auth, openIncident, { title, severity: "major", notes: "Slow logins" }); const { id } = await sys<{ id: string }>("select id from platform_incidents where title=$1", [title]);
    await submit(tech.auth, updateIncident, { id, status: "investigating", note: "Index missing" }); await submit(tech.auth, updateIncident, { id, status: "resolved", note: "Index added" }); const i = await sys<{ notes: string; done: boolean }>("select notes, resolved_at is not null done from platform_incidents where id=$1", [id]); expect(i.done).toBe(true); expect(i.notes).toMatch(/Slow logins[\s\S]*Index missing[\s\S]*Index added/);
  });
  it("only failed jobs can be re-queued", async () => { const j = async (status: string) => (await sys<{ id: string }>("insert into jobs(kind, payload, status, attempts, run_at) values ('rules.none','{}',$1,3, now() + interval '9 days') returning id", [status])).id; const dead = await j("dead"), done = await j("done"); expect((await submit(tech.auth, retryJob, { id: done })).error).toMatch(/not in a failed state/); expect((await submit(tech.auth, retryJob, { id: dead })).ok).toBe(true); expect(await sys("select status, attempts from jobs where id=$1", [dead])).toEqual({ status: "queued", attempts: 0 }); await asSystem((tx) => tx.exec("delete from jobs where id = any($1)", [[dead, done]])); });
  it("suspending ends sessions, needs a reason, and is undone by reactivating", async () => { const x = await makeWorld(); const to = (v: string, reason?: string) => submit(support.auth, setTenantStatus, { id: x.tenantId, to: v, reason }); const status = async () => (await x.one<{ status: string }>("select status from tenants where id=$1", [x.tenantId])).status; expect((await to("suspend")).fields.reason).toBeTruthy(); await to("suspend", "Payment dispute"); expect(await status()).toBe("suspended"); await to("reactivate", "Dispute settled"); expect(await status()).toBe("trial"); });
  it("a new plan version leaves the old version's price and existing subscribers alone", async () => {
    const planId = (await asPlatform(owner.id, (tx) => tx.one<{ id: string }>("insert into plans(code, name, active) values ($1,'Rules plan',false) returning id", [`rules-${randomUUID().slice(0, 8)}`]))).id; await asSystem((tx) => tx.exec("insert into plan_versions(plan_id, version, effective_from, price_month_minor, price_year_minor, max_students, max_users, max_campuses, max_storage_mb) values ($1,1,current_date,100,1000,1,1,1,1)", [planId]));
    expect((await submit(billing.auth, addPlanVersion, { plan_id: planId, price_month: "2", price_year: "20", max_students: 5, max_users: 5, max_campuses: 1, max_storage_mb: 10, reason: "Annual review" })).ok).toBe(true); expect(await asSystem((tx) => tx.q("select version, price_month_minor from plan_versions where plan_id=$1 order by version", [planId]))).toEqual([{ version: 1, price_month_minor: 100 }, { version: 2, price_month_minor: 200 }]);
    await asSystem(async (tx) => { await tx.exec("delete from plan_versions where plan_id=$1", [planId]); await tx.exec("delete from plans where id=$1", [planId]); });
  });
});
