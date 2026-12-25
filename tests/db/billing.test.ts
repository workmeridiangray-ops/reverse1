import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asSystem, pool } from "@/lib/db";
import { createInvoice, runRenewals, settlePlatformEvent } from "@/lib/billing";
import { createTenant } from "@/lib/tenants";

let T = "", SUB = ""; const U = String(Date.now());
const one = <R extends object>(sql: string) => asSystem((tx) => tx.one<R>(sql.replace(/\{T\}/g, `'${T}'`)));
beforeAll(async () => {
  await asSystem(async (tx) => {
    const u = await tx.one<{ id: string }>("insert into users(email, full_name, password_hash) values ($1,'B','x') returning id", [`bill-${Date.now()}@t.test`]);
    T = (await createTenant(tx, { name: `Bill ${Date.now()}`, ownerUserId: u.id, planCode: "growth" })).id;
    SUB = (await tx.one<{ id: string }>("select id from subscriptions where tenant_id=$1", [T])).id;
    await tx.exec("update subscriptions set status='active', trial_ends_at=null, current_period_start=now()-interval '31 days', current_period_end=now()-interval '1 hour' where id=$1", [SUB]);
    await tx.exec("update tenants set status='active' where id=$1", [T]);
  });
}, 30000);
afterAll(async () => { await pool().end(); });

describe("subscription lifecycle", () => {
  it("a lapsed period becomes past_due with a grace window and a renewal invoice", async () => {
    await asSystem((tx) => runRenewals(tx));
    const s = await one<{ status: string; grace: boolean }>("select status, grace_ends_at > now() + interval '6 days' as grace from subscriptions where tenant_id={T}");
    expect(s).toEqual({ status: "past_due", grace: true });
    expect((await one<{ n: number }>("select count(*)::int as n from platform_invoices where tenant_id={T} and status='open'")).n).toBe(1);
    expect((await one<{ status: string }>("select status from tenants where id={T}")).status).toBe("past_due");
  });
  it("running the job twice does not issue a second renewal invoice", async () => {
    await asSystem((tx) => runRenewals(tx));
    expect((await one<{ n: number }>("select count(*)::int as n from platform_invoices where tenant_id={T}")).n).toBe(1);
  });
  it("after the grace period the subscription expires and the workspace is suspended (read-only)", async () => {
    await asSystem((tx) => tx.exec("update subscriptions set grace_ends_at = now() - interval '1 minute' where id=$1", [SUB]));
    await asSystem((tx) => runRenewals(tx));
    expect((await one<{ status: string }>("select status from subscriptions where tenant_id={T}")).status).toBe("expired");
    expect(await one<{ status: string; suspended_reason: string }>("select status, suspended_reason from tenants where id={T}")).toEqual({ status: "suspended", suspended_reason: "Subscription expired" });
  });
  it("a late successful payment restores access: subscription active with a fresh period, workspace active again", async () => {
    await asSystem(async (tx) => {
      const inv = await tx.one<{ id: string; total_minor: number }>("select id, total_minor::float from platform_invoices where tenant_id=$1", [T]);
      await tx.exec("insert into platform_payments(tenant_id, invoice_id, provider, provider_order_id, amount_minor, status) values ($1,$2,'test',$4,$3,'created')", [T, inv.id, inv.total_minor, `order_renew_${U}`]);
      expect(await settlePlatformEvent(tx, "test", { eventId: `evt_renew_${U}`, type: "payment.succeeded", orderId: `order_renew_${U}`, paymentId: `pay_renew_${U}`, amountMinor: inv.total_minor })).toBe("processed");
      expect(await settlePlatformEvent(tx, "test", { eventId: `evt_renew_${U}`, type: "payment.succeeded", orderId: `order_renew_${U}`, paymentId: `pay_renew_${U}`, amountMinor: inv.total_minor })).toBe("duplicate");
    });
    const s = await one<{ status: string; ok: boolean }>("select status, current_period_end > now() + interval '27 days' as ok from subscriptions where tenant_id={T}");
    expect(s).toEqual({ status: "active", ok: true });
    expect((await one<{ status: string }>("select status from tenants where id={T}")).status).toBe("active");
  });
  it("scheduled cancellation takes effect at period end; no renewal invoice is created", async () => {
    await asSystem((tx) => tx.exec("update subscriptions set cancel_at_period_end=true, current_period_end=now()-interval '1 minute' where id=$1", [SUB]));
    await asSystem((tx) => runRenewals(tx));
    expect((await one<{ status: string }>("select status from subscriptions where tenant_id={T}")).status).toBe("cancelled");
    expect((await one<{ n: number }>("select count(*)::int as n from platform_invoices where tenant_id={T} and status='open'")).n).toBe(0);
  });
  it("upgrade invoices are prorated and carry frozen GST", async () => {
    await asSystem((tx) => tx.exec("update subscriptions set status='active', cancel_at_period_end=false, current_period_start=now()-interval '15 days', current_period_end=now()+interval '15 days' where id=$1", [SUB]));
    const r = await asSystem((tx) => createInvoice(tx, { tenantId: T, planCode: "university", interval: "month", kind: "upgrade", subscriptionId: SUB }));
    const inv = await one<{ subtotal_minor: number; tax_minor: number; total_minor: number }>(`select subtotal_minor::float, tax_minor::float, total_minor::float from platform_invoices where id='${r.invoiceId}'`);
    expect(inv.subtotal_minor).toBeGreaterThan(0); expect(inv.subtotal_minor).toBeLessThan(8_999_900 - 3_999_900); // about half of the difference
    expect(inv.tax_minor).toBe(Math.floor((inv.subtotal_minor * 18 + 50) / 100)); expect(inv.total_minor).toBe(inv.subtotal_minor + inv.tax_minor);
  });
});
