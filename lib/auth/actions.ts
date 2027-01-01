"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { asSystem, enterTenant, run } from "../db";
import { DUMMY_HASH, decrypt, encrypt, hashPassword, randomToken, sha256, verifyPassword } from "../crypto";
import { mails, queueEmail } from "../email";
import { friendly, UserError } from "../errors";
import { formObject, zs } from "../action";
import type { FormState } from "../form-state";
import { rateLimit } from "../ratelimit";
import { createTenant } from "../tenants";
import { clearSessionCookie, COOKIE, createSession, getAuth } from "./session";
import { newTotpSecret, otpauthUri, verifyTotp } from "./totp";

const now = () => Date.now();
const fail = (e: unknown): FormState => { const f = friendly(e); return { error: f.message, fields: f.fields, nonce: now() }; };
const isRedirect = (e: unknown) => typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
const ip = async () => ((await headers()).get("x-forwarded-for") ?? "unknown").split(",")[0]!.trim();
function parse<S extends z.ZodTypeAny>(schema: S, fd: FormData): z.infer<S> {
  const r = schema.safeParse(formObject(fd));
  if (!r.success) { const fields: Record<string, string> = {}; for (const i of r.error.issues) { const k = i.path.join("."); if (!fields[k]) fields[k] = i.message === "Required" ? "This field is required." : i.message; } throw new UserError("Please fix the highlighted fields.", fields); }
  return r.data;
}
const password = z.string({ required_error: "Choose a password." }).min(10, "Use at least 10 characters.").max(128).refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), "Include at least one letter and one number.");

export async function signUp(_: FormState, fd: FormData): Promise<FormState> {
  let email = "";
  try {
    const i = parse(z.object({ name: zs.str(100), email: zs.email, phone: zs.opt(20), institution: zs.str(120), password, terms: z.literal("on", { errorMap: () => ({ message: "Please accept the terms to continue." }) }) }), fd);
    email = i.email;
    await rateLimit(`signup:${await ip()}`, 20, 3600);
    await asSystem(async (tx) => {
      if (await tx.maybe("select 1 from users where email=$1", [i.email])) throw new UserError("An account with this email already exists. Sign in or reset your password.", { email: "Already registered." });
      const u = await tx.one<{ id: string }>("insert into users(email, full_name, phone, password_hash) values ($1,$2,$3,$4) returning id", [i.email, i.name, i.phone ?? null, await hashPassword(i.password)]);
      await createTenant(tx, { name: i.institution, ownerUserId: u.id });
      const token = randomToken();
      await tx.exec(`insert into user_tokens(user_id, kind, token_hash, expires_at) values ($1,'verify_email',$2, now() + interval '24 hours')`, [u.id, sha256(token)]);
      await queueEmail(tx, mails.verify(i.email, i.name, token));
    });
  } catch (e) { return fail(e); }
  redirect(`/verify/sent?email=${encodeURIComponent(email)}`);
}
export async function resendVerification(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { email } = parse(z.object({ email: zs.email }), fd);
    await rateLimit(`resend:${email}`, 3, 3600, "Too many requests. Check your inbox and spam folder, or try again in an hour.");
    await asSystem(async (tx) => {
      const u = await tx.maybe<{ id: string; full_name: string; email_verified_at: Date | null }>("select id, full_name, email_verified_at from users where email=$1", [email]);
      if (!u || u.email_verified_at) return;
      const token = randomToken(); await tx.exec(`insert into user_tokens(user_id, kind, token_hash, expires_at) values ($1,'verify_email',$2, now() + interval '24 hours')`, [u.id, sha256(token)]);
      await queueEmail(tx, mails.verify(email, u.full_name, token));
    });
    return { ok: true, message: "If that address needs verification, a new link is on its way.", nonce: now() };
  } catch (e) { return fail(e); }
}
export async function consumeVerifyToken(token: string): Promise<"ok" | "invalid"> {
  return asSystem(async (tx) => {
    const t = await tx.maybe<{ user_id: string }>(`update user_tokens set used_at=now() where token_hash=$1 and kind='verify_email' and used_at is null and expires_at > now() returning user_id`, [sha256(token)]);
    if (!t) return "invalid"; await tx.exec("update users set email_verified_at = coalesce(email_verified_at, now()) where id=$1", [t.user_id]); return "ok";
  });
}
async function afterLogin(userId: string, next?: string): Promise<never> {
  const d = await asSystem(async (tx) => ({
    tenants: await tx.q<{ tenant_id: string }>(`select m.tenant_id from memberships m join tenants t on t.id=m.tenant_id where m.user_id=$1 and m.status='active' and t.status<>'closed'`, [userId]),
    role: (await tx.one<{ platform_role: string | null }>("select platform_role from users where id=$1", [userId])).platform_role }));
  await asSystem((tx) => tx.exec("update users set last_login_at=now(), failed_logins=0, locked_until=null where id=$1", [userId]));
  const safe = next && next.startsWith("/") && !next.startsWith("//") ? next : undefined;
  if (d.tenants.length === 1) { await createSession(userId, d.tenants[0]!.tenant_id); redirect(safe ?? "/app"); }
  await createSession(userId, null);
  redirect(safe ?? (d.tenants.length === 0 && d.role ? "/admin" : "/workspaces"));
}
export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const i = parse(z.object({ email: zs.email, password: z.string().min(1, "Enter your password."), next: z.string().optional() }), fd);
    await rateLimit(`login:ip:${await ip()}`, 60, 900); await rateLimit(`login:${i.email}`, 12, 900);
    const u = await asSystem((tx) => tx.maybe<{ id: string; password_hash: string; status: string; email_verified_at: Date | null; locked_until: Date | null; totp_enabled: boolean }>("select id, password_hash, status, email_verified_at, locked_until, totp_enabled from users where email=$1", [i.email]));
    const ok = await verifyPassword(i.password, u?.password_hash ?? DUMMY_HASH);
    if (u?.locked_until && u.locked_until.getTime() > now()) throw new UserError("Too many failed attempts. This account is locked for 15 minutes; you can also reset your password.");
    if (!u || !ok || u.status !== "active") { if (u) await asSystem((tx) => tx.exec(`update users set failed_logins=failed_logins+1, locked_until = case when failed_logins+1 >= 5 then now() + interval '15 minutes' else locked_until end where id=$1`, [u.id])); throw new UserError("That email and password do not match. Check them and try again, or reset your password."); }
    if (!u.email_verified_at) throw new UserError("Please verify your email first. We can send the link again from below.", { email: "Email not verified." }, "unverified");
    if (u.totp_enabled) {
      const t = randomToken(); await asSystem((tx) => tx.exec(`insert into user_tokens(user_id, kind, token_hash, expires_at) values ($1,'mfa_login',$2, now() + interval '5 minutes')`, [u.id, sha256(t)]));
      (await cookies()).set("cr_mfa", t, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 300 });
      redirect(`/login/2fa${i.next ? `?next=${encodeURIComponent(i.next)}` : ""}`);
    }
    await afterLogin(u.id, i.next);
  } catch (e) { if (isRedirect(e)) throw e; return fail(e); }
  return {};
}
export async function verifyTwoFactor(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const i = parse(z.object({ code: z.string().min(6, "Enter the 6-digit code or a recovery code.").max(20), next: z.string().optional() }), fd);
    const cookie = (await cookies()).get("cr_mfa")?.value; if (!cookie) throw new UserError("Your sign-in timed out. Please start again.", undefined, "expired");
    await rateLimit(`mfa:${sha256(cookie)}`, 8, 300);
    const row = await asSystem((tx) => tx.maybe<{ id: string; user_id: string }>(`select id, user_id from user_tokens where token_hash=$1 and kind='mfa_login' and used_at is null and expires_at > now()`, [sha256(cookie)]));
    if (!row) throw new UserError("Your sign-in timed out. Please start again.", undefined, "expired");
    const u = await asSystem((tx) => tx.one<{ totp_secret: string; recovery_codes: string[] }>("select totp_secret, recovery_codes from users where id=$1", [row.user_id]));
    const code = i.code.replace(/\s|-/g, ""); let good = /^\d{6}$/.test(code) && verifyTotp(decrypt(u.totp_secret), code);
    if (!good) { const h = sha256(code.toLowerCase()); if (u.recovery_codes.includes(h)) { good = true; await asSystem((tx) => tx.exec("update users set recovery_codes=array_remove(recovery_codes,$2) where id=$1", [row.user_id, h])); } }
    if (!good) throw new UserError("That code is not valid. Check your authenticator app or use a recovery code.", { code: "Incorrect code." });
    await asSystem((tx) => tx.exec("update user_tokens set used_at=now() where id=$1", [row.id])); (await cookies()).delete("cr_mfa");
    await afterLogin(row.user_id, i.next);
  } catch (e) { if (isRedirect(e)) throw e; return fail(e); }
  return {};
}
export async function signOut() {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (raw) await asSystem((tx) => tx.exec("update sessions set revoked_at=now(), revoked_reason='signed out' where token_hash=$1", [sha256(raw)]));
  await clearSessionCookie(); redirect("/login?reason=signedout");
}
export async function requestReset(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { email } = parse(z.object({ email: zs.email }), fd);
    await rateLimit(`forgot:${email}`, 3, 3600, "Too many reset requests for this address. Please try again in an hour."); await rateLimit(`forgot:ip:${await ip()}`, 30, 3600);
    await asSystem(async (tx) => { const u = await tx.maybe<{ id: string }>("select id from users where email=$1 and status='active'", [email]); if (!u) return;
      const token = randomToken(); await tx.exec(`insert into user_tokens(user_id, kind, token_hash, expires_at) values ($1,'reset_password',$2, now() + interval '1 hour')`, [u.id, sha256(token)]); await queueEmail(tx, mails.reset(email, token)); });
    return { ok: true, message: "If an account exists for that address, a reset link is on its way. It is valid for one hour.", nonce: now() };
  } catch (e) { return fail(e); }
}
export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const i = parse(z.object({ token: z.string().min(10), password, confirm: z.string() }), fd);
    if (i.password !== i.confirm) throw new UserError("The passwords do not match.", { confirm: "Does not match." });
    await asSystem(async (tx) => {
      const t = await tx.maybe<{ user_id: string }>(`update user_tokens set used_at=now() where token_hash=$1 and kind='reset_password' and used_at is null and expires_at > now() returning user_id`, [sha256(i.token)]);
      if (!t) throw new UserError("This reset link is invalid or has expired. Request a new one.", undefined, "expired");
      await tx.exec("update users set password_hash=$2, failed_logins=0, locked_until=null, email_verified_at=coalesce(email_verified_at, now()) where id=$1", [t.user_id, await hashPassword(i.password)]);
      await tx.exec("update sessions set revoked_at=now(), revoked_reason='password reset' where user_id=$1 and revoked_at is null", [t.user_id]);
    });
  } catch (e) { return fail(e); }
  redirect("/login?reason=reset");
}
export async function acceptInvite(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const i = parse(z.object({ token: z.string().min(10), name: zs.opt(100), password: z.string().optional() }), fd);
    const me = await getAuth(); let userId = "", tenantId = "";
    await asSystem(async (tx) => {
      const found = await tx.maybe<{ tenant_id: string }>("select tenant_id from invitations where token_hash=$1", [sha256(i.token)]);
      if (found) await enterTenant(tx, found.tenant_id);
      const inv = await tx.maybe<{ id: string; tenant_id: string; email: string; role_id: string; department_id: string | null; campus_ids: string[]; student_id: string | null; guardian_of: string | null; status: string; expires_at: Date }>(`select id, tenant_id, email, role_id, department_id, campus_ids, student_id, guardian_of, status, expires_at from invitations where token_hash=$1 for update`, [sha256(i.token)]);
      if (!inv || inv.status !== "pending" || inv.expires_at.getTime() < now()) throw new UserError("This invitation is no longer valid. Ask the institution to send a new one.", undefined, "expired");
      let u = await tx.maybe<{ id: string }>("select id from users where email=$1", [inv.email]);
      if (u) { if (!me || me.user.id !== u.id) throw new UserError("An account already exists for this email. Sign in first, then open the invitation link again.", undefined, "signin"); }
      else { if (!i.name) throw new UserError("Enter your name.", { name: "Required." }); const pw = password.safeParse(i.password); if (!pw.success) throw new UserError("Please choose a stronger password.", { password: pw.error.issues[0]?.message ?? "Invalid." });
        u = await tx.one<{ id: string }>("insert into users(email, full_name, password_hash, email_verified_at) values ($1,$2,$3, now()) returning id", [inv.email, i.name, await hashPassword(pw.data)]); }
      if (await tx.maybe("select 1 from memberships where tenant_id=$1 and user_id=$2 and status='active'", [inv.tenant_id, u.id])) throw new UserError("You already have access to this institution with this email address. Ask them to invite a different address.", undefined, "expired"); // accepting would silently replace the access they have
      await tx.exec(`insert into memberships(tenant_id, user_id, role_id, department_id, campus_ids, student_id, guardian_of) values ($1,$2,$3,$4,$5,$6,$7) on conflict (tenant_id, user_id) do update set status='active', role_id=excluded.role_id, department_id=excluded.department_id, campus_ids=excluded.campus_ids, student_id=excluded.student_id, guardian_of=excluded.guardian_of`, [inv.tenant_id, u.id, inv.role_id, inv.department_id, inv.campus_ids, inv.student_id, inv.guardian_of]);
      await tx.exec("update invitations set status='accepted', accepted_at=now() where id=$1", [inv.id]);
      await tx.exec(`insert into audit_log(tenant_id, actor_id, action, entity, entity_id) values ($1,$2,'invitation.accepted','invitation',$3)`, [inv.tenant_id, u.id, inv.id]);
      userId = u.id; tenantId = inv.tenant_id;
    });
    if (!me) await createSession(userId, tenantId); else await asSystem((tx) => tx.exec("update sessions set tenant_id=$2 where id=$1", [me.sessionId, tenantId]));
  } catch (e) { return fail(e); }
  redirect("/app");
}
export async function switchWorkspace(fd: FormData) {
  const a = await getAuth(); if (!a) redirect("/login");
  const id = z.string().uuid().safeParse(fd.get("tenant_id")); if (!id.success) redirect("/workspaces");
  const ok = await run({ userId: a.user.id, tenantId: id.data }, (tx) => tx.maybe(`select 1 from memberships m join tenants t on t.id=m.tenant_id where m.user_id=$1 and m.tenant_id=$2 and m.status='active' and t.status<>'closed'`, [a.user.id, id.data]));
  if (!ok) redirect("/workspaces?reason=denied");
  await asSystem((tx) => tx.exec("update sessions set tenant_id=$2 where id=$1", [a.sessionId, id.data])); redirect("/app");
}
const needUser = () => getAuth().then((a) => { if (!a) throw new UserError("Your session has expired. Sign in again."); return a; });
export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const a = await needUser(); const i = parse(z.object({ current: z.string().min(1, "Enter your current password."), password, confirm: z.string() }), fd);
    if (i.password !== i.confirm) throw new UserError("The passwords do not match.", { confirm: "Does not match." });
    await rateLimit(`chpw:${a.user.id}`, 8, 900);
    await run({ userId: a.user.id }, async (tx) => { const u = await tx.one<{ password_hash: string }>("select password_hash from users where id=$1", [a.user.id]); if (!(await verifyPassword(i.current, u.password_hash))) throw new UserError("Your current password is incorrect.", { current: "Incorrect." }); await tx.exec("update users set password_hash=$2 where id=$1", [a.user.id, await hashPassword(i.password)]); });
    await asSystem((tx) => tx.exec("update sessions set revoked_at=now(), revoked_reason='password changed' where user_id=$1 and id<>$2 and revoked_at is null", [a.user.id, a.sessionId]));
    return { ok: true, message: "Password changed. Other devices were signed out.", nonce: now() };
  } catch (e) { return fail(e); }
}
export async function revokeOtherSessions() { const a = await getAuth(); if (!a) redirect("/login"); await asSystem((tx) => tx.exec("update sessions set revoked_at=now(), revoked_reason='revoked by user' where user_id=$1 and id<>$2 and revoked_at is null", [a.user.id, a.sessionId])); redirect("/account/security"); }
export async function beginTotp(_: FormState): Promise<FormState> {
  try { const a = await needUser(); if (a.user.totpEnabled) throw new UserError("Two-factor authentication is already on."); const s = newTotpSecret();
    await run({ userId: a.user.id }, (tx) => tx.exec("update users set totp_secret=$2 where id=$1", [a.user.id, encrypt(s)])); return { ok: true, message: `${s}|${otpauthUri(s, a.user.email)}`, nonce: now() }; } catch (e) { return fail(e); }
}
export async function confirmTotp(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const a = await needUser(); const { code } = parse(z.object({ code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your app.") }), fd); const codes: string[] = [];
    await run({ userId: a.user.id }, async (tx) => { const u = await tx.one<{ totp_secret: string | null }>("select totp_secret from users where id=$1", [a.user.id]);
      if (!u.totp_secret || !verifyTotp(decrypt(u.totp_secret), code)) throw new UserError("That code is not valid. Check the time on your phone and try again.", { code: "Incorrect code." });
      for (let n = 0; n < 8; n++) codes.push(randomToken(6).toLowerCase().replace(/[^a-z0-9]/g, "x").slice(0, 10)); await tx.exec("update users set totp_enabled=true, recovery_codes=$2 where id=$1", [a.user.id, codes.map((c) => sha256(c))]); });
    return { ok: true, message: `Two-factor authentication is on. Save these recovery codes now; they are shown once: ${codes.join("  ")}`, nonce: now() };
  } catch (e) { return fail(e); }
}
export async function disableTotp(_: FormState, fd: FormData): Promise<FormState> {
  try { const a = await needUser(); const { current } = parse(z.object({ current: z.string().min(1, "Enter your password.") }), fd);
    await run({ userId: a.user.id }, async (tx) => { const u = await tx.one<{ password_hash: string }>("select password_hash from users where id=$1", [a.user.id]); if (!(await verifyPassword(current, u.password_hash))) throw new UserError("Your password is incorrect.", { current: "Incorrect." }); await tx.exec("update users set totp_enabled=false, totp_secret=null, recovery_codes='{}' where id=$1", [a.user.id]); });
    return { ok: true, message: "Two-factor authentication is off.", nonce: now() }; } catch (e) { return fail(e); }
}
export async function updateProfile(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const a = await needUser(); const i = parse(z.object({ full_name: z.string().trim().min(2, "Enter your name.").max(120), phone: z.string().trim().max(20).regex(/^[0-9+() -]*$/, "Use digits, spaces, + and - only.").optional() }), fd);
    await run({ userId: a.user.id }, (tx) => tx.exec("update users set full_name=$2, phone=$3, notify_email=$4 where id=$1", [a.user.id, i.full_name, i.phone || null, fd.get("notify_email") === "1"]));
    return { ok: true, message: "Profile saved.", nonce: now() };
  } catch (e) { return fail(e); }
}
export async function revokeSession(fd: FormData) {
  const a = await getAuth(); if (!a) redirect("/login"); const id = String(fd.get("id") ?? ""); if (!/^[0-9a-f-]{36}$/.test(id) || id === a.sessionId) redirect("/account/profile");
  await asSystem((tx) => tx.exec("update sessions set revoked_at=now(), revoked_reason='revoked by user' where id=$1 and user_id=$2 and revoked_at is null", [id, a.user.id])); redirect("/account/profile");
}
