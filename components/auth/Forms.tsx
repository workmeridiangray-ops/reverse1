"use client";
import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/ui/Form";
import { CheckboxField, Grid, TextField } from "@/components/ui/Field";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { acceptInvite, beginTotp, changePassword, confirmTotp, disableTotp, requestReset, resendVerification, resetPassword, signIn, signUp, verifyTwoFactor } from "@/lib/auth/actions";
export function SignUpForm() {
  return (<ActionForm action={signUp} draftKey="signup" className="space-y-4">
    <TextField label="Institution name" name="institution" example="St. Xavier’s College" autoComplete="organization" />
    <Grid><TextField label="Your name" name="name" autoComplete="name" /><TextField label="Phone" name="phone" type="tel" optional autoComplete="tel" /></Grid>
    <TextField label="Work email" name="email" type="email" autoComplete="email" hint="We’ll send a verification link here." />
    <TextField label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." />
    <CheckboxField name="terms" label="I agree to the Terms of service and Privacy policy" />
    <p className="text-sm"><Link href="/legal/terms" target="_blank">Terms</Link> · <Link href="/legal/privacy" target="_blank">Privacy</Link></p>
    <SubmitButton pendingLabel="Creating your workspace…">Create workspace &amp; start trial</SubmitButton></ActionForm>);
}
export const SignInForm = ({ next }: { next?: string }) => (<ActionForm action={signIn} className="space-y-4">{next ? <input type="hidden" name="next" value={next} /> : null}<TextField label="Email" name="email" type="email" autoComplete="username" /><TextField label="Password" name="password" type="password" autoComplete="current-password" /><SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton></ActionForm>);
export const TwoFactorForm = ({ next }: { next?: string }) => (<ActionForm action={verifyTwoFactor} className="space-y-4">{next ? <input type="hidden" name="next" value={next} /> : null}<TextField label="Authenticator code or recovery code" name="code" inputMode="numeric" autoComplete="one-time-code" hint="Open your authenticator app and enter the 6-digit code." /><SubmitButton pendingLabel="Checking…">Verify</SubmitButton></ActionForm>);
export const ResendForm = ({ email }: { email?: string }) => (<ActionForm action={resendVerification} className="space-y-3"><TextField label="Email" name="email" type="email" defaultValue={email} /><SubmitButton variant="secondary" pendingLabel="Sending…">Resend verification link</SubmitButton></ActionForm>);
export const ForgotForm = () => (<ActionForm action={requestReset} className="space-y-4"><TextField label="Email" name="email" type="email" autoComplete="username" /><SubmitButton pendingLabel="Sending…">Send reset link</SubmitButton></ActionForm>);
export const ResetForm = ({ token }: { token: string }) => (<ActionForm action={resetPassword} className="space-y-4"><input type="hidden" name="token" value={token} /><TextField label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." /><TextField label="Confirm new password" name="confirm" type="password" autoComplete="new-password" /><SubmitButton>Set new password</SubmitButton></ActionForm>);
export const InviteForm = ({ token, existing }: { token: string; existing: boolean }) => (<ActionForm action={acceptInvite} className="space-y-4"><input type="hidden" name="token" value={token} />{existing ? null : (<><TextField label="Your name" name="name" autoComplete="name" /><TextField label="Choose a password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." /></>)}<SubmitButton pendingLabel="Joining…">{existing ? "Accept invitation" : "Create account & join"}</SubmitButton></ActionForm>);
export const PasswordForm = () => (<ActionForm action={changePassword} resetOnSuccess className="space-y-4"><TextField label="Current password" name="current" type="password" autoComplete="current-password" /><TextField label="New password" name="password" type="password" autoComplete="new-password" /><TextField label="Confirm new password" name="confirm" type="password" autoComplete="new-password" /><SubmitButton>Change password</SubmitButton></ActionForm>);
export function TotpSetup({ enabled }: { enabled: boolean }) {
  const [secret, setSecret] = useState<{ s: string; uri: string } | null>(null); const [err, setErr] = useState("");
  if (enabled) return (<ActionForm action={disableTotp} className="space-y-4"><p>Two-factor authentication is <b>on</b>.</p><TextField label="Confirm with your password to turn it off" name="current" type="password" autoComplete="current-password" /><SubmitButton variant="secondary">Turn off two-factor</SubmitButton></ActionForm>);
  return (<div className="space-y-4">{!secret ? (<><p className="text-ink-700">Add a second step to sign-in using an authenticator app.</p>{err ? <p role="alert" className="text-danger-fg">{err}</p> : null}
    <button type="button" className="min-h-touch rounded border border-brand-700 bg-brand-700 px-4 font-semibold text-white" onClick={async () => { const r = await beginTotp({}); if (r.ok && r.message) { const [s, uri] = r.message.split("|"); setSecret({ s: s!, uri: uri! }); } else setErr(r.error ?? "Could not start setup."); }}>Set up authenticator</button></>) : (<>
    <p>In your authenticator app choose “Enter a setup key” and type this key (time-based):</p><p className="break-all rounded border border-line bg-sunken px-3 py-2 font-mono text-lg" data-testid="totp-secret">{secret.s}</p>
    <ActionForm action={confirmTotp} className="space-y-3"><TextField label="Enter the 6-digit code to confirm" name="code" inputMode="numeric" autoComplete="one-time-code" /><SubmitButton>Turn on two-factor</SubmitButton></ActionForm></>)}</div>);
}
