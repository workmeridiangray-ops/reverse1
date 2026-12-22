import "server-only";
import { plat, tx, UserError, type Db } from "./db";
import { audit } from "./audit";
import { notifyPerm } from "./notify";
import { formatINR } from "@/lib/domain/money";

const API = "https://api.razorpay.com/v1", TIMEOUT_MS = 20_000;
type ProviderRefund = { id: string; amount: number; payment_id: string; status: "pending" | "processed" | "failed"; receipt?: string | null };
type Reply = { ok: true; body: any } | { ok: false; status: number; why: string };
/** status 0 means no usable answer arrived, so the request may or may not have been carried out. */
async function razorpay(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<Reply> {
  const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: secret } = process.env;
  try {
    const res = await fetch(API + path, { method: init.method ?? "GET", signal: AbortSignal.timeout(TIMEOUT_MS), body: init.body ? JSON.stringify(init.body) : undefined,
      headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"), ...(init.key ? { "X-Refund-Idempotency": init.key } : {}) } });
    const body = await res.json().catch(() => null);
    if (res.ok) return body ? { ok: true, body } : { ok: false, status: 0, why: "The provider sent an unreadable answer." };
    return { ok: false, status: res.status, why: String(body?.error?.description ?? `The provider answered with error ${res.status}.`).slice(0, 300) };
  } catch { return { ok: false, status: 0, why: "The provider did not answer in time." }; }
}
const configured = () => !!process.env.RAZORPAY_KEY_ID && !!process.env.RAZORPAY_KEY_SECRET;
const paymentIdOf = (inv: { reconciliation_ref: string | null }) => /\/(pay_[A-Za-z0-9]+)$/.exec(inv.reconciliation_ref ?? "")?.[1] ?? null;
const totalOf = (inv: any) => Number(inv.amount_paise) + Number(inv.tax_paise);
const lockInvoice = async (c: Db, id: string) => (await c.query("select * from platform_invoices where id=$1 for update", [id])).rows[0];
/** What can still be refunded: refunds on their way count as spent. */
const leftOf = async (c: Db, inv: any) => totalOf(inv) - Number((await c.query("select coalesce(sum(amount_paise),0) s from platform_refunds where invoice_id=$1 and status<>'failed'", [inv.id])).rows[0].s);
async function recount(c: Db, invoiceId: string) {
  await c.query(`update platform_invoices i set refunded_paise=r.s, status=case when i.status not in ('paid','refunded') then i.status when r.s >= i.amount_paise+i.tax_paise then 'refunded' else 'paid' end
    from (select coalesce(sum(amount_paise),0) s from platform_refunds where invoice_id=$1 and status='processed') r where i.id=$1`, [invoiceId]);
}
async function check(c: Db, invoiceId: string, amount: number, reason: string) {
  if (!reason.trim()) throw new UserError("Reason is required."); if (!Number.isSafeInteger(amount) || amount <= 0) throw new UserError("Enter an amount greater than zero.");
  const inv = await lockInvoice(c, invoiceId); if (!inv || inv.status !== "paid") throw new UserError("Only paid invoices can be refunded.");
  const left = await leftOf(c, inv); if (amount > left) throw new UserError(`At most ${formatINR(Math.max(0, left))} of this invoice can still be refunded.`);
  return inv;
}
/** Sends money back. The refund is stored before the provider is called, so a crash or timeout can never lose track of it or pay twice. */
export async function requestRefund(by: string, invoiceId: string, amount: number, reason: string) {
  const id = await tx(async (c) => {
    const inv = await check(c, invoiceId, amount, reason); const pay = paymentIdOf(inv);
    if (!["razorpay", "sandbox"].includes(inv.provider)) throw new UserError("This invoice was not paid online. Refund it by hand, then record it here.");
    if (inv.provider === "razorpay" && !configured()) throw new UserError("Razorpay keys are not set on this installation. Nothing was sent.", "provider");
    if (inv.provider === "razorpay" && !pay) throw new UserError("The Razorpay payment ID is not known for this invoice. Refund it in the Razorpay dashboard, then record it here.");
    if ((await c.query("select 1 from platform_refunds where invoice_id=$1 and status='sending'", [invoiceId])).rowCount) throw new UserError("An earlier refund of this invoice has no confirmed result yet. Check that one first.", "conflict");
    const r = (await c.query("insert into platform_refunds(invoice_id,company_id,amount_paise,reason,source,provider,payment_id,status,created_by) values ($1,$2,$3,$4,'app',$5,$6,'sending',$7) returning id", [invoiceId, inv.company_id, amount, reason.trim(), inv.provider, pay, by])).rows[0].id as string;
    await audit(c, { userId: by, companyId: inv.company_id }, "platform.refund_requested", "platform_invoice", invoiceId, { amount, refund: r }, reason.trim()); return r;
  });
  return checkRefund(id);
}
/** For money returned outside the app. `providerRefundId` stops the same refund being counted again when its webhook arrives. */
export async function recordRefund(by: string, invoiceId: string, amount: number, reason: string, providerRefundId?: string) {
  await tx(async (c) => {
    const inv = await check(c, invoiceId, amount, reason);
    if (providerRefundId && (await c.query("select 1 from platform_refunds where provider is not distinct from $1 and provider_refund_id=$2", [inv.provider, providerRefundId])).rowCount) throw new UserError("That refund is already listed.", "conflict");
    await c.query("insert into platform_refunds(invoice_id,company_id,amount_paise,reason,source,provider,payment_id,provider_refund_id,status,created_by) values ($1,$2,$3,$4,'recorded',$5,$6,$7,'processed',$8)", [invoiceId, inv.company_id, amount, reason.trim(), inv.provider, paymentIdOf(inv), providerRefundId || null, by]);
    await recount(c, invoiceId); await audit(c, { userId: by, companyId: inv.company_id }, "platform.refund_recorded", "platform_invoice", invoiceId, { amount, providerRefundId }, reason.trim());
  });
}
/** First send, safe retry after an unknown result, or status check of a pending refund. Always the same idempotency key and body. */
export async function checkRefund(id: string): Promise<{ status: string; error: string | null }> {
  const r = (await plat("update platform_refunds set attempts=attempts+1, updated_at=now() where id=$1 and status in ('sending','pending') and source<>'recorded' returning *", [id])).rows[0];
  if (r) {
    if (r.provider === "sandbox") await settle(id, { id: "sbx_rfnd_" + id.slice(0, 8), status: "processed" });
    else if (!configured()) throw new UserError("Razorpay keys are not set on this installation. Nothing was sent.", "provider");
    else if (r.status === "pending") { const g = await razorpay(`/refunds/${encodeURIComponent(r.provider_refund_id)}`); if (g.ok) await accept(r, g.body); else await note(id, g.why); }
    else {
      const s = await razorpay(`/payments/${r.payment_id}/refund`, { method: "POST", key: r.id, body: { amount: Number(r.amount_paise), speed: "normal", receipt: r.id, notes: { invoiceId: r.invoice_id } } });
      if (s.ok) await accept(r, s.body);
      else if (s.status < 400 || s.status >= 500 || [408, 409, 429].includes(s.status)) await note(id, s.why);
      else if (r.attempts === 1) await settle(id, { status: "failed", error: s.why });
      else {   // an earlier attempt may have gone through: only call it failed once the provider's own list does not contain it
        const l = await razorpay(`/payments/${r.payment_id}/refunds?count=100`); const items: ProviderRefund[] | undefined = l.ok && Array.isArray(l.body.items) ? l.body.items : undefined; const hit = items?.find((x) => x.receipt === r.id);
        if (hit) await accept(r, hit); else if (items && items.length < 100) await settle(id, { status: "failed", error: s.why }); else await note(id, s.why);
      }
    }
  }
  const now = (await plat("select status, error from platform_refunds where id=$1", [id])).rows[0]; if (!now) throw new UserError("Refund not found."); return now;
}
const note = (id: string, why: string) => plat("update platform_refunds set error=$2, updated_at=now() where id=$1 and status in ('sending','pending')", [id, why]);
async function accept(r: any, b: ProviderRefund) {
  if (typeof b.id !== "string" || Number(b.amount) !== Number(r.amount_paise) || b.payment_id !== r.payment_id || !["pending", "processed", "failed"].includes(b.status)) return void (await note(r.id, "The provider's answer does not match this refund. Check it in the Razorpay dashboard."));
  await settle(r.id, { id: b.id, status: b.status, error: b.status === "failed" ? "The provider could not complete this refund." : null });
}
/** Stores an outcome once and keeps the invoice total in step. A late "pending" never overrides a final result. */
async function settle(id: string, o: { id?: string; status: "pending" | "processed" | "failed"; error?: string | null }) {
  const done = await tx(async (c) => {
    const f = (await c.query("select invoice_id from platform_refunds where id=$1", [id])).rows[0]; if (!f) return; const inv = await lockInvoice(c, f.invoice_id);
    const u = (await c.query("update platform_refunds set status=$2, provider_refund_id=coalesce(provider_refund_id,$3), error=$4, updated_at=now() where id=$1 and status<>$2 and not ($2='pending' and status in ('processed','failed')) returning *", [id, o.status, o.id ?? null, o.error ?? null])).rows[0];
    if (!u) return; await recount(c, f.invoice_id); await audit(c, { companyId: inv.company_id, label: "payment provider" }, "platform.refund_" + o.status, "platform_invoice", inv.id, { refund: id, amount: u.amount_paise, error: o.error ?? undefined }); return { u, inv };
  });
  if (done && o.status === "processed") await notifyPerm(done.inv.company_id, "admin.billing", `Refund of ${formatINR(done.u.amount_paise)} sent`, "/app/settings/billing", `For invoice ${done.inv.number}, to your original payment method.`);
}
/** Refund webhooks: updates our own refunds, and adds refunds made directly in the provider's dashboard. */
export async function applyRefundEvent(provider: string, event: string, payload: any) {
  const e = payload?.refund?.entity, orderId = payload?.payment?.entity?.order_id; if (!e?.id || !(Number(e.amount) > 0)) throw new Error("Refund event without refund details");
  const status = event === "refund.failed" ? "failed" : event === "refund.processed" ? "processed" : e.status; if (!["pending", "processed", "failed"].includes(status)) return;
  const error = status === "failed" ? "The provider could not complete this refund." : null;
  const id = await tx(async (c) => {
    const known = async () => (await c.query("select * from platform_refunds where provider=$1 and (provider_refund_id=$2 or (id::text=$3 and payment_id=$4 and provider_refund_id is null)) order by (provider_refund_id is null) limit 1", [provider, e.id, e.receipt ?? "", e.payment_id])).rows[0];
    let r = await known();
    if (!r) {
      const f = (await c.query("select id from platform_invoices where provider=$1 and (provider_ref=$2 or reconciliation_ref = provider_ref || '/' || $3)", [provider, orderId ?? "", String(e.payment_id)])).rows[0]; if (!f) throw new Error("No invoice for refund " + e.id);
      const inv = await lockInvoice(c, f.id); if (!inv.paid_at) return null;   // automatic refund of a payment that never settled this invoice
      r = await known() ?? (await c.query("update platform_refunds set provider_refund_id=$2 where id=(select id from platform_refunds where invoice_id=$1 and source='recorded' and provider_refund_id is null and amount_paise=$3 order by created_at limit 1) returning *", [inv.id, e.id, e.amount])).rows[0];
      if (!r) r = (await c.query("insert into platform_refunds(invoice_id,company_id,amount_paise,reason,source,provider,payment_id,provider_refund_id,status) values ($1,$2,$3,'Made in the provider dashboard','provider',$4,$5,$6,'pending') returning *", [inv.id, inv.company_id, e.amount, provider, e.payment_id, e.id])).rows[0];
    }
    if (Number(r.amount_paise) !== Number(e.amount)) throw new Error(`Refund ${e.id} has a different amount than our record`);
    return r.id as string;
  });
  if (id) await settle(id, { id: e.id, status, error });
}
export const listRefunds = async () => (await plat("select r.*, i.number, c.name company, u.email from platform_refunds r join platform_invoices i on i.id=r.invoice_id join companies c on c.id=r.company_id left join users u on u.id=r.created_by order by (r.status='sending') desc, r.created_at desc limit 40")).rows;
