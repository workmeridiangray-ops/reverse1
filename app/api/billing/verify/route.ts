import { NextResponse } from "next/server"; import { z } from "zod"; import { getAuth } from "@/lib/auth/session"; import { asSystem } from "@/lib/db"; import { settlePlatformEvent } from "@/lib/billing"; import { platformGateway, verifyCheckout } from "@/lib/payments/provider";
export const dynamic = "force-dynamic";
/** Browser callback after Razorpay Checkout: verifies the signature; the webhook stays authoritative and settlement is idempotent. */
export async function POST(req: Request) {
  const a = await getAuth(); if (!a?.workspace) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const b = z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() }).safeParse(await req.json().catch(() => null)); if (!b.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const g = platformGateway(); if (!verifyCheckout(g, b.data.razorpay_order_id, b.data.razorpay_payment_id, b.data.razorpay_signature)) return NextResponse.json({ error: "signature mismatch" }, { status: 400 });
  const r = await asSystem(async (tx) => { const p = await tx.maybe<{ amount_minor: number }>("select amount_minor from platform_payments where provider_order_id=$1 and tenant_id=$2", [b.data.razorpay_order_id, a.workspace!.id]); if (!p) return "unknown"; return settlePlatformEvent(tx, g.mode, { eventId: `chk_${b.data.razorpay_payment_id}`, type: "payment.succeeded", orderId: b.data.razorpay_order_id, paymentId: b.data.razorpay_payment_id, amountMinor: p.amount_minor }); });
  return NextResponse.json({ ok: true, result: r });
}
