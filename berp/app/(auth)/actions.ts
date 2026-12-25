"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/rules/nav";
import { appUrl } from "@/lib/origin";

const msg = (e: string) => encodeURIComponent(e);

export async function signIn(form: FormData) {
  const sb = await createClient();
  const { error } = await sb.auth.signInWithPassword({ email: String(form.get("email") ?? "").trim(), password: String(form.get("password") ?? "") });
  if (error) redirect(`/login?error=${msg("Email or password is incorrect.")}`);
  redirect(safeNext(String(form.get("next") ?? "")));
}

export async function signUp(form: FormData) {
  const sb = await createClient();
  const password = String(form.get("password") ?? "");
  const invite = String(form.get("invite") ?? "").replace(/[^0-9a-f]/g, "");
  const back = (e: string) => redirect(`/signup?error=${msg(e)}${invite ? `&invite=${invite}` : ""}`);
  if (password.length < 10) back("Use at least 10 characters for the password.");
  const name = String(form.get("name") ?? "").trim().slice(0, 100), company = String(form.get("company") ?? "").trim();
  const { data, error } = await sb.auth.signUp({ email: String(form.get("email") ?? "").trim(), password, options: { data: { full_name: name, company, invite }, emailRedirectTo: `${await appUrl()}/auth/confirm?next=${encodeURIComponent(invite ? `/invite?token=${invite}` : "/workspaces")}` } });
  if (error) back(error.message);
  if (!data.session) redirect(`/login?ok=${msg("Check your email to verify your address, then sign in.")}`);
  if (invite) {
    const { error: ei } = await sb.rpc("accept_invitation", { p_token: invite });
    if (ei) redirect(`/invite?token=${invite}&error=${msg(ei.message)}`);
    await sb.from("profiles").update({ full_name: name }).eq("user_id", data.user!.id);
    redirect("/app");
  }
  if (company.length >= 2) {
    const { error: e2 } = await sb.rpc("create_workspace", { p_name: company });
    if (e2) redirect(`/workspaces?error=${msg(e2.message)}`);
    await sb.from("profiles").update({ full_name: name }).eq("user_id", data.user!.id);
  }
  redirect("/app");
}

export async function signOut() {
  const sb = await createClient();
  await sb.auth.signOut();
  redirect("/");
}

/** Always answers the same way, so it cannot be used to find out who has an account. */
export async function forgotPassword(form: FormData) {
  const sb = await createClient();
  await sb.auth.resetPasswordForEmail(String(form.get("email") ?? "").trim(), { redirectTo: `${await appUrl()}/auth/confirm?next=/reset` });
  redirect(`/forgot?ok=${msg("If that email has an account, a reset link is on its way. It works once and expires in an hour.")}`);
}
export async function setNewPassword(form: FormData) {
  const p = String(form.get("password") ?? "");
  if (p.length < 10) redirect(`/reset?error=${msg("Use at least 10 characters for the password.")}`);
  if (p !== String(form.get("again") ?? "")) redirect(`/reset?error=${msg("The two passwords do not match.")}`);
  const sb = await createClient();
  const { error } = await sb.auth.updateUser({ password: p });
  if (error) redirect(`/reset?error=${msg(error.message)}`);
  await sb.auth.signOut({ scope: "others" }); // anyone else still signed in with the old password is out
  redirect(`/app?ok=${msg("Password changed. Other devices were signed out.")}`);
}
export async function verifyMfa(form: FormData) {
  const sb = await createClient();
  const { data } = await sb.auth.mfa.listFactors();
  const factor = data?.totp?.[0];
  if (!factor) redirect("/login");
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: String(form.get("code") ?? "").replace(/\s/g, "") });
  if (error) redirect(`/mfa?error=${msg("That code is not right. Codes change every 30 seconds; try the current one.")}`);
  redirect("/app");
}
export async function acceptInvite(form: FormData) {
  const token = String(form.get("token") ?? "").replace(/[^0-9a-f]/g, "");
  const sb = await createClient();
  const { error } = await sb.rpc("accept_invitation", { p_token: token });
  if (error) redirect(`/invite?token=${token}&error=${msg(error.message)}`);
  redirect(`/app?ok=${msg("Welcome. You have joined the workspace.")}`);
}
