import { today } from "./rules/time"; import type { Tx } from "./db"; import { dues, type LedgerTotals } from "./rules/grades"; import type { NormalisedEvent } from "./payments/provider"; import { emitEvent } from "./webhooks-out";
export async function ledgerTotals(tx: Tx, studentId: string): Promise<LedgerTotals> {
  const rows = await tx.q<{ kind: keyof LedgerTotals; s: number }>("select kind, coalesce(sum(amount_minor),0)::float as s from fee_ledger where student_id=$1 group by kind", [studentId]);
  const t: LedgerTotals = { demand: 0, adjustment: 0, concession: 0, scholarship_award: 0, payment: 0, refund: 0, sponsor_receipt: 0 }; for (const r of rows) t[r.kind] = r.s; return t;
}
export const duesFor = async (tx: Tx, studentId: string) => dues(await ledgerTotals(tx, studentId));
/** Post a payment to the ledger exactly once (unique index) and issue a receipt number. */
export async function recordPaymentSuccess(tx: Tx, tenantId: string, paymentId: string, by?: string) {
  const p = await tx.one<{ student_id: string; term_id: string | null; amount_minor: number; status: string; receipt_no: string | null }>("select student_id, term_id, amount_minor, status, receipt_no from fee_payments where id=$1 for update", [paymentId]);
  if (["succeeded", "refunded", "partially_refunded"].includes(p.status)) return p;
  const n = (await tx.one<{ n: number }>("select nextval('receipt_seq')::int as n")).n; const receipt = `RCPT-${today().slice(0, 4)}-${String(n).padStart(6, "0")}`;
  await tx.exec("update fee_payments set status='succeeded', receipt_no=$2, updated_at=now() where id=$1", [paymentId, receipt]);
  await tx.exec("insert into fee_ledger(tenant_id, student_id, term_id, kind, amount_minor, payment_id, created_by, note) values ($1,$2,$3,'payment',$4,$5,$6,$7) on conflict do nothing", [tenantId, p.student_id, p.term_id, p.amount_minor, paymentId, by ?? null, receipt]);
  await emitEvent(tx, tenantId, "fee.payment_received", { payment_id: paymentId, student_id: p.student_id, amount_minor: p.amount_minor, receipt }); return { ...p, status: "succeeded", receipt_no: receipt };
}
/** Idempotent gateway callback for student fees: duplicates, late successes after a failure and amount mismatches are handled. */
export async function settleFeePayment(tx: Tx, tenantId: string, ev: NormalisedEvent): Promise<string> {
  if ((await tx.exec("insert into idempotency_keys(key, scope) values ($1,'fee_webhook') on conflict do nothing", [`${tenantId}:fee:${ev.eventId}`])) === 0) return "duplicate";
  const p = await tx.maybe<{ id: string; amount_minor: number; status: string }>("select id, amount_minor, status from fee_payments where provider_order_id=$1 for update", [ev.orderId ?? ""]); if (!p) return "unknown";
  if (ev.type === "payment.succeeded") { if (ev.amountMinor !== undefined && ev.amountMinor !== p.amount_minor) { await tx.exec("update fee_payments set failure_reason='amount mismatch — hold for review', updated_at=now() where id=$1", [p.id]); return "mismatch"; }
    await tx.exec("update fee_payments set provider_payment_id=coalesce($2, provider_payment_id), reconciliation_ref=$3 where id=$1", [p.id, ev.paymentId ?? null, `razorpay:${ev.paymentId}`]); await recordPaymentSuccess(tx, tenantId, p.id); return "processed"; }
  if (ev.type === "payment.failed" && p.status !== "succeeded") { await tx.exec("update fee_payments set status='failed', failure_reason=$2, updated_at=now() where id=$1", [p.id, ev.reason ?? "Payment failed"]); return "processed"; }
  return "ignored";
}
