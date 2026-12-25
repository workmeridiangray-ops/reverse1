"use client";
import { useActionState } from "react";
import { confirmMfa, startMfa, type Enrol } from "@/app/app/shared-actions";
import { SubmitButton } from "./SubmitButton";
export function MfaEnroll() {
  const [s, start, busy] = useActionState<Enrol>(startMfa, {});
  if (!s.id) return <form action={start}>{s.error && <p role="alert" className="mb-2 text-danger">{s.error}</p>}<button className="btn btn-primary" disabled={busy}>{busy ? "Working…" : "Turn on two-step sign-in"}</button></form>;
  return (
    <form action={confirmMfa} className="space-y-3"><input type="hidden" name="id" value={s.id} /><p>Scan this with an authenticator app, then enter the 6-digit code it shows.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={s.qr} alt="QR code for your authenticator app" width={180} height={180} /><p className="text-sm">Cannot scan? Type this key: <code className="break-all" data-secret>{s.secret}</code></p>
      <label className="block text-sm font-medium">Code<input name="code" required inputMode="numeric" autoComplete="one-time-code" className="input mt-1 max-w-40" /></label><SubmitButton>Confirm</SubmitButton></form>
  );
}
