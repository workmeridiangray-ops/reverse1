"use server";
import { act, must, str } from "@/lib/action";
import { checkFile } from "@/lib/rules/files";
import { safeNext } from "@/lib/rules/nav";
import { sendEmail } from "@/lib/email";
import { appUrl } from "@/lib/origin";
import { createClient as plainClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const backOf = (f: FormData, d = "/app") => safeNext(str(f, "back"), d);

export async function saveView(f: FormData) {
  const page = safeNext(str(f, "page"));
  await act(page, `${page}?${str(f, "query")}`, "View saved", async (sb) => {
    const { data: { user } } = await sb.auth.getUser();
    must(await sb.from("saved_views").insert({ tenant_id: (await sb.rpc("current_tenant")).data, user_id: user!.id, page, name: str(f, "name"), query: str(f, "query") }).select("id"));
  });
}
export async function deleteView(f: FormData) { const b = backOf(f); await act(b, b, "View deleted", async (sb) => { must(await sb.from("saved_views").delete().eq("id", str(f, "id")).select("id")); }); }

export async function uploadFile(f: FormData) {
  const b = backOf(f);
  await act(b, b, "File added", async (sb) => {
    const file = f.get("file"); if (!(file instanceof File)) throw new Error("Choose a file");
    const bytes = new Uint8Array(await file.arrayBuffer()), c = checkFile(file.name, bytes);
    if ("error" in c) throw new Error(c.error);
    must(await sb.rpc("add_attachment", { p_entity: str(f, "entity"), p_id: str(f, "entity_id"), p_name: c.name, p_mime: c.mime, p_base64: Buffer.from(bytes).toString("base64") }));
  });
}
export async function removeFile(f: FormData) { const b = backOf(f); await act(b, b, "File removed", async (sb) => { must(await sb.rpc("remove_attachment", { p_id: str(f, "id") })); }); }

// ---- profile
export async function saveProfile(f: FormData) {
  await act("/app/profile", "/app/profile", "Profile saved", async (sb) => { const { data: { user } } = await sb.auth.getUser(); must(await sb.from("profiles").update({ full_name: str(f, "name").slice(0, 100) }).eq("user_id", user!.id).select("user_id")); });
}
export async function changePassword(f: FormData) {
  await act("/app/profile", "/app/profile", "Password changed. Other devices were signed out.", async (sb) => {
    const p = String(f.get("password") ?? ""); if (p.length < 10) throw new Error("Use at least 10 characters for the password");
    const { data: { user } } = await sb.auth.getUser();
    // checked with a throw-away client so this session keeps its two-step level
    const probe = plainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    if ((await probe.auth.signInWithPassword({ email: user!.email!, password: String(f.get("current") ?? "") })).error) throw new Error("Your current password is not right");
    const { error } = await sb.auth.updateUser({ password: p }); if (error) throw error;
    await sb.auth.signOut({ scope: "others" });
  });
}
export async function signOutOthers() { await act("/app/profile", "/app/profile", "Other devices were signed out", async (sb) => { const { error } = await sb.auth.signOut({ scope: "others" }); if (error) throw error; }); }
export async function savePrefs(f: FormData) {
  await act("/app/profile", "/app/profile", "Notification choices saved", async (sb) => { for (const k of ["approval", "decision", "task", "leave", "stock"]) must(await sb.rpc("set_notification_pref", { p_kind: k, p_in_app: f.get(`${k}_app`) === "on", p_email: f.get(`${k}_mail`) === "on" })); });
}
export type Enrol = { id?: string; qr?: string; secret?: string; error?: string };
export async function startMfa(_: Enrol): Promise<Enrol> {
  const sb = await createClient();
  const { data: list } = await sb.auth.mfa.listFactors();
  if (list?.totp?.length) return { error: "Two-step sign-in is already on" };
  for (const x of list?.all ?? []) if (x.status !== "verified") await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator", issuer: "BERP" });
  return error ? { error: error.message } : { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}
export async function confirmMfa(f: FormData) {
  await act("/app/profile", "/app/profile", "Two-step sign-in is on", async (sb) => { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: str(f, "id"), code: str(f, "code").replace(/\s/g, "") }); if (error) throw new Error("That code is not right. Start again and use the current code."); });
}
export async function stopMfa() {
  await act("/app/profile", "/app/profile", "Two-step sign-in is off", async (sb) => { const { data } = await sb.auth.mfa.listFactors(); for (const x of data?.totp ?? []) { const { error } = await sb.auth.mfa.unenroll({ factorId: x.id }); if (error) throw error; } });
}
export async function readNotifications(f: FormData) { await act("/app/notifications", "/app/notifications", "Marked as read", async (sb) => { must(await sb.rpc("mark_notifications_read", { p_id: str(f, "id") || null })); }); }

// ---- team
export async function inviteMember(f: FormData) {
  await act("/app/settings", "/app/settings", "Invitation created", async (sb) => {
    const email = str(f, "email"), token = must(await sb.rpc("create_invitation", { p_email: email, p_role: str(f, "role") })) as string, link = `${await appUrl()}/invite?token=${token}`;
    const { data: t } = await sb.from("tenants").select("name").eq("id", (await sb.rpc("current_tenant")).data).single();
    const sent = await sendEmail(email, `Join ${t?.name} on BERP`, `You have been invited to ${t?.name} as ${str(f, "role")}. The link works once and expires in 7 days.`, { href: link, label: "Accept the invitation" });
    return `/app/settings?${sent ? `invited=${encodeURIComponent(email)}` : `invitelink=${encodeURIComponent(link)}`}`;
  });
}
export async function revokeInvite(f: FormData) { await act("/app/settings", "/app/settings", "Invitation withdrawn", async (sb) => { must(await sb.rpc("revoke_invitation", { p_id: str(f, "id") })); }); }
export async function changeRole(f: FormData) { await act("/app/settings", "/app/settings", "Role changed", async (sb) => { must(await sb.rpc("set_member_role", { p_user: str(f, "user"), p_role: str(f, "role") })); }); }
