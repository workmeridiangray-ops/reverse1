import { NextResponse } from "next/server"; import { normaliseRazorpay, platformGateway, verifyWebhook } from "@/lib/payments/provider"; import { tenantWebhook } from "@/lib/fees-webhook"; import { platformWebhook } from "@/lib/billing";
export const dynamic = "force-dynamic";
/** Razorpay → us. Signature-verified and idempotent on x-razorpay-event-id; platform subscription events use the platform secret, student-fee events the institution's own. */
export async function POST(req: Request) {
  const raw = await req.text(); const sig = req.headers.get("x-razorpay-signature") ?? ""; const eventId = req.headers.get("x-razorpay-event-id") ?? ""; if (!eventId) return NextResponse.json({ error: "missing event id" }, { status: 400 });
  let body: unknown; try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); } const ev = normaliseRazorpay(eventId, body);
  try {
    const g = platformGateway(); if (verifyWebhook(g.webhookSecret, raw, sig)) return NextResponse.json({ ok: true, result: await platformWebhook(g.mode, ev) });
    const handled = await tenantWebhook(raw, sig, ev); if (handled) return NextResponse.json({ ok: true, result: handled });
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  } catch (e) { console.error("[webhook]", e); return NextResponse.json({ error: "processing failed; will be retried" }, { status: 500 }); }
}
