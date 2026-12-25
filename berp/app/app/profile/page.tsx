import type { Metadata } from "next";
import { requireCtx } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Field, Flash, PageHeader, Table, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { MfaEnroll } from "@/components/ui/MfaEnroll";
import { emailConfigured } from "@/lib/email";
import { changePassword, savePrefs, saveProfile, signOutOthers, stopMfa } from "../shared-actions";
export const metadata: Metadata = { title: "Your profile" };
const KINDS: [string, string][] = [["approval", "An approval is waiting for me"], ["decision", "My approval request was decided"], ["task", "A task was assigned to me"], ["leave", "Leave requests and decisions"], ["stock", "Purchase requests to decide"]];
export default async function Profile({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const q = await searchParams; const ctx = await requireCtx(); const sb = await createClient();
  const [{ data: p }, { data: s }, { data: prefs }, { data: f }] = await Promise.all([sb.from("profiles").select("full_name").eq("user_id", ctx.userId).single(), sb.rpc("my_sessions"), sb.from("notification_prefs").select("*"), sb.auth.mfa.listFactors()]);
  const pref = (k: string) => (prefs ?? []).find((x: any) => x.kind === k) ?? { in_app: true, email: false };
  return (
    <><PageHeader title="Your profile" sub={ctx.email} /><Flash ok={q.ok} error={q.error} />
      <div className="grid gap-4 lg:grid-cols-2">
        <form action={saveProfile} className="card space-y-3 p-5"><h2 className="font-semibold">Name</h2><Field label="Full name" name="name"><TextInput name="name" required maxLength={100} defaultValue={p?.full_name} autoComplete="name" /></Field><SubmitButton>Save name</SubmitButton></form>
        <form action={changePassword} className="card space-y-3 p-5"><h2 className="font-semibold">Password</h2><Field label="Current password" name="current"><TextInput name="current" type="password" required autoComplete="current-password" /></Field><Field label="New password" name="password" hint="At least 10 characters."><TextInput name="password" type="password" required minLength={10} autoComplete="new-password" /></Field><SubmitButton>Change password</SubmitButton></form>
        <section className="card space-y-3 p-5" aria-label="Two-step sign-in"><h2 className="font-semibold">Two-step sign-in</h2>{f?.totp?.length ? <form action={stopMfa} className="space-y-2"><p className="text-ok">On. You are asked for a code each time you sign in.</p><SubmitButton variant="danger">Turn off</SubmitButton></form> : <><p className="text-sm text-muted">Protects your account even if someone learns your password.</p><MfaEnroll /></>}</section>
        <form action={savePrefs} className="card space-y-3 p-5"><h2 className="font-semibold">Notifications</h2><table className="w-full text-sm"><thead><tr><th scope="col" className="text-left">Tell me when</th><th scope="col">In app</th><th scope="col">Email</th></tr></thead><tbody>{KINDS.map(([k, l]) => <tr key={k}><td className="py-1">{l}</td><td className="text-center"><input type="checkbox" name={`${k}_app`} defaultChecked={pref(k).in_app} aria-label={`${l}: in app`} className="h-5 w-5" /></td><td className="text-center"><input type="checkbox" name={`${k}_mail`} defaultChecked={pref(k).email} aria-label={`${l}: email`} className="h-5 w-5" /></td></tr>)}</tbody></table>{!emailConfigured() && <p className="text-sm text-muted">Email sending is not set up on this server yet; in-app notices work.</p>}<SubmitButton>Save choices</SubmitButton></form>
      </div>
      <h2 className="mb-2 mt-8 font-semibold">Where you are signed in</h2>
      <Table head={["Device", "Address", "Signed in", "Last active", ""]}>{((s as any[]) ?? []).map((x) => <tr key={x.id}><td className="td">{x.user_agent ?? "Unknown"}</td><td className="td">{x.ip ?? "—"}</td><td className="td">{String(x.created_at).slice(0, 16).replace("T", " ")}</td><td className="td">{String(x.last_active ?? x.created_at).slice(0, 16).replace("T", " ")}</td><td className="td">{x.is_current ? "This device" : ""}</td></tr>)}</Table>
      <form action={signOutOthers} className="mt-3"><SubmitButton variant="danger">Sign out all other devices</SubmitButton></form><p className="mt-1 text-sm text-muted">Another device can keep working for up to an hour, until its current pass runs out.</p></>
  );
}
