import { NextResponse } from "next/server"; import { z } from "zod"; import { dbCtx, getAuth, type TenantAuth } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { decrypt } from "@/lib/crypto"; import { settleFeePayment } from "@/lib/fees"; import { verifyCheckout } from "@/lib/payments/provider";
export const dynamic = "force-dynamic";
/** Student fee checkout callback: verified with the INSTITUTION's key secret; the signed webhook stays authoritative and settlement is idempotent. */
export async function POST(req: Request) {
  const a = await getAuth(); if (!a?.workspace || !a.membership?.studentId) return NextResponse.json({ error: "unauthorised" }, { status: 401 }); const t = a as TenantAuth;
  const b = z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() }).safeParse(await req.json().catch(() => null)); if (!b.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const r = await run(dbCtx(t), async (tx) => {
    const p = await tx.maybe<{ amount_minor: number }>("select amount_minor::float from fee_payments where provider_order_id=$1 and student_id=$2", [b.data.razorpay_order_id, t.membership.studentId]); const c = await tx.maybe<{ key_secret_enc: string }>("select key_secret_enc from tenant_payment_config"); if (!p || !c) return "unknown";
    if (!verifyCheckout({ keyId: "", keySecret: decrypt(c.key_secret_enc), webhookSecret: "", mode: "razorpay" }, b.data.razorpay_order_id, b.data.razorpay_payment_id, b.data.razorpay_signature)) return "bad_signature";
    return settleFeePayment(tx, t.workspace.id, { eventId: `chk_${b.data.razorpay_payment_id}`, type: "payment.succeeded", orderId: b.data.razorpay_order_id, paymentId: b.data.razorpay_payment_id, amountMinor: p.amount_minor }); });
  return r === "bad_signature" ? NextResponse.json({ error: "signature mismatch" }, { status: 400 }) : NextResponse.json({ ok: true, result: r });
}
