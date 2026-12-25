import { hmacHex, safeEqualHex, randomToken } from "../crypto"; import { env } from "../env";
export interface Gateway { keyId: string; keySecret: string; webhookSecret: string; mode: "razorpay" | "test" }
export const platformGateway = (): Gateway => env.paymentMode === "test" ? { keyId: "test", keySecret: "test-secret", webhookSecret: "test-webhook-secret", mode: "test" } : { ...env.razorpay, mode: "razorpay" };
const auth = (g: Gateway) => `Basic ${Buffer.from(`${g.keyId}:${g.keySecret}`).toString("base64")}`;
export async function createOrder(g: Gateway, o: { amountMinor: number; receipt: string; notes?: Record<string, string> }): Promise<{ orderId: string }> {
  if (g.mode === "test") return { orderId: `order_test_${randomToken(9)}` };
  const res = await fetch("https://api.razorpay.com/v1/orders", { method: "POST", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/json", authorization: auth(g) }, body: JSON.stringify({ amount: o.amountMinor, currency: "INR", receipt: o.receipt.slice(0, 40), notes: o.notes ?? {} }) });
  if (!res.ok) throw new Error(`Razorpay order failed: ${res.status}`); return { orderId: ((await res.json()) as { id: string }).id };
}
export async function refundPayment(g: Gateway, paymentId: string, amountMinor: number): Promise<string> {
  if (g.mode === "test") return `rfnd_test_${randomToken(6)}`;
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`, { method: "POST", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/json", authorization: auth(g) }, body: JSON.stringify({ amount: amountMinor }) });
  if (!res.ok) throw new Error(`Razorpay refund failed: ${res.status}`); return ((await res.json()) as { id: string }).id;
}
export const checkoutSignature = (g: Gateway, orderId: string, paymentId: string) => hmacHex(g.keySecret, `${orderId}|${paymentId}`);
export const verifyCheckout = (g: Gateway, o: string, p: string, sig: string) => safeEqualHex(checkoutSignature(g, o, p), sig);
export const verifyWebhook = (secret: string, raw: string, sig: string) => safeEqualHex(hmacHex(secret, raw), sig);
export interface NormalisedEvent { eventId: string; type: "payment.succeeded" | "payment.failed" | "refund.processed" | "other"; orderId?: string; paymentId?: string; amountMinor?: number; reason?: string }
export function normaliseRazorpay(eventId: string, body: any): NormalisedEvent {
  const p = body?.payload?.payment?.entity;
  switch (body?.event) {
    case "payment.captured": case "order.paid": return { eventId, type: "payment.succeeded", orderId: p?.order_id ?? body?.payload?.order?.entity?.id, paymentId: p?.id, amountMinor: p?.amount };
    case "payment.failed": return { eventId, type: "payment.failed", orderId: p?.order_id, paymentId: p?.id, reason: p?.error_description ?? "Payment failed" };
    case "refund.processed": return { eventId, type: "refund.processed", paymentId: body?.payload?.refund?.entity?.payment_id, amountMinor: body?.payload?.refund?.entity?.amount };
    default: return { eventId, type: "other" };
  }
}
