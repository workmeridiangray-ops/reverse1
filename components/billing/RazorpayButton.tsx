"use client";
import { useState } from "react"; import { Button } from "@/components/ui/Button";
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open(): void } } }
export function RazorpayButton({ keyId, orderId, amountMinor, name, email, verifyUrl = "/api/billing/verify", doneUrl = "/app/billing?paid=1", merchant = "CampusRun" }: { keyId: string; orderId: string; amountMinor: number; name: string; email: string; verifyUrl?: string; doneUrl?: string; merchant?: string }) {
  const [state, setState] = useState<"idle" | "loading" | "verifying" | "error">("idle"); const [msg, setMsg] = useState("");
  async function pay() { setState("loading"); setMsg("");
    try { if (!window.Razorpay) await new Promise<void>((res, rej) => { const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = () => res(); s.onerror = () => rej(new Error("Could not load the payment window. Check your connection and try again.")); document.body.appendChild(s); });
      new window.Razorpay!({ key: keyId, order_id: orderId, amount: amountMinor, currency: "INR", name: merchant, description: name, prefill: { email }, handler: async (r: Record<string, string>) => { setState("verifying"); const res = await fetch(verifyUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) }); if (res.ok) window.location.assign(doneUrl); else { setState("error"); setMsg("We could not confirm the payment yet. If you were charged, it is applied automatically within a few minutes."); } }, modal: { ondismiss: () => setState("idle") } }).open(); setState("idle"); }
    catch (e) { setState("error"); setMsg(e instanceof Error ? e.message : "Payment could not be started."); } }
  return (<div className="space-y-2"><Button onClick={pay} disabled={state === "loading" || state === "verifying"}>{state === "verifying" ? "Confirming payment…" : "Pay securely with Razorpay"}</Button>{msg ? <p role="alert" className="text-danger-fg">{msg}</p> : null}</div>);
}
