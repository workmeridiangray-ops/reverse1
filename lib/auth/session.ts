import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { asSystem, run } from "../db";
import { randomToken, sha256 } from "../crypto";
import { env } from "../env";
import { workspaceMode } from "../rules/billing";
import type { Perm } from "../perm";
export const COOKIE = "cr_session";
const IDLE_MS = 12 * 3600_000, ABSOLUTE_MS = 14 * 24 * 3600_000;
export interface AuthUser { id: string; email: string; fullName: string; platformRole: string | null; totpEnabled: boolean }
export interface Workspace { id: string; name: string; slug: string; status: string; mode: "ok" | "readonly" | "blocked"; setup: Record<string, boolean>; subscription: { status: string; interval: string; planName: string; trialEndsAt: string | null; periodEnd: string | null; graceEndsAt: string | null; cancelAtPeriodEnd: boolean } | null }
export interface Membership { id: string; roleKey: string; roleName: string; permissions: string[]; departmentId: string | null; campusIds: string[]; studentId: string | null; guardianOf: string | null }
export interface Auth { sessionId: string; user: AuthUser; workspace: Workspace | null; membership: Membership | null }
export interface TenantAuth extends Auth { workspace: Workspace; membership: Membership }
export async function setSessionCookie(raw: string) { (await cookies()).set(COOKIE, raw, { httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/", maxAge: ABSOLUTE_MS / 1000 }); }
export async function clearSessionCookie() { (await cookies()).delete(COOKIE); }
export async function createSession(userId: string, tenantId: string | null = null): Promise<string> {
  const raw = randomToken(32); const h = await headers();
  await asSystem((tx) => tx.exec(`insert into sessions(user_id, token_hash, tenant_id, mfa_ok, ip, user_agent, expires_at) values ($1,$2,$3,true,$4,$5, now() + $6::interval)`,
    [userId, sha256(raw), tenantId, (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim().slice(0, 64) || null, (h.get("user-agent") ?? "").slice(0, 200), `${ABSOLUTE_MS} milliseconds`]));
  await setSessionCookie(raw); return raw;
}
/** Resolve user, workspace and membership. Re-checked against the database on every request, so revoking access is immediate. */
export const getAuth = cache(async (): Promise<Auth | null> => {
  const raw = (await cookies()).get(COOKIE)?.value; if (!raw) return null;
  const s = await asSystem((tx) => tx.maybe<{ sid: string; tenant_id: string | null; last_seen_at: Date; expires_at: Date; revoked_at: Date | null; uid: string; email: string; full_name: string; platform_role: string | null; totp_enabled: boolean; status: string }>(
    `select s.id as sid, s.tenant_id, s.last_seen_at, s.expires_at, s.revoked_at, u.id as uid, u.email, u.full_name, u.platform_role, u.totp_enabled, u.status from sessions s join users u on u.id=s.user_id where s.token_hash=$1`, [sha256(raw)]));
  const now = Date.now();
  if (!s || s.revoked_at || s.expires_at.getTime() < now || now - s.last_seen_at.getTime() > IDLE_MS || s.status !== "active") return null;
  if (now - s.last_seen_at.getTime() > 60_000) await asSystem((tx) => tx.exec("update sessions set last_seen_at=now() where id=$1", [s.sid])).catch(() => undefined);
  const user: AuthUser = { id: s.uid, email: s.email, fullName: s.full_name, platformRole: s.platform_role, totpEnabled: s.totp_enabled };
  if (!s.tenant_id) return { sessionId: s.sid, user, workspace: null, membership: null };
  const d = await run({ userId: s.uid, tenantId: s.tenant_id }, async (tx) => ({
    m: await tx.maybe<{ id: string; status: string; department_id: string | null; campus_ids: string[]; student_id: string | null; guardian_of: string | null; role_key: string; role_name: string; permissions: string[] }>(`select m.id, m.status, m.department_id, m.campus_ids, m.student_id, m.guardian_of, r.key as role_key, r.name as role_name, r.permissions from memberships m join roles r on r.id=m.role_id and r.tenant_id=m.tenant_id where m.user_id=$1 and m.tenant_id=$2`, [s.uid, s.tenant_id]),
    t: await tx.maybe<{ id: string; name: string; slug: string; status: string; setup: Record<string, boolean> }>("select id, name, slug, status, setup from tenants where id=$1", [s.tenant_id]),
    sub: await tx.maybe<{ status: string; interval: string; plan_name: string; trial_ends_at: Date | null; current_period_end: Date | null; grace_ends_at: Date | null; cancel_at_period_end: boolean }>(`select s.status, s.interval, p.name as plan_name, s.trial_ends_at, s.current_period_end, s.grace_ends_at, s.cancel_at_period_end from subscriptions s join plan_versions v on v.id=s.plan_version_id join plans p on p.id=v.plan_id where s.tenant_id=$1 order by s.created_at desc limit 1`, [s.tenant_id]) }));
  if (!d.t || !d.m || d.m.status !== "active") return { sessionId: s.sid, user, workspace: null, membership: null };
  const { m, t, sub } = d;
  const mode = workspaceMode({ tenantStatus: t.status, subStatus: (sub?.status as never) ?? null, trialEndsAt: sub?.trial_ends_at ?? null, graceEndsAt: sub?.grace_ends_at ?? null, now: new Date() });
  return { sessionId: s.sid, user, workspace: { id: t.id, name: t.name, slug: t.slug, status: t.status, mode, setup: t.setup ?? {},
    subscription: sub ? { status: sub.status, interval: sub.interval, planName: sub.plan_name, trialEndsAt: sub.trial_ends_at?.toISOString() ?? null, periodEnd: sub.current_period_end?.toISOString() ?? null, graceEndsAt: sub.grace_ends_at?.toISOString() ?? null, cancelAtPeriodEnd: sub.cancel_at_period_end } : null },
    membership: { id: m.id, roleKey: m.role_key, roleName: m.role_name, permissions: m.permissions, departmentId: m.department_id, campusIds: m.campus_ids, studentId: m.student_id, guardianOf: m.guardian_of } };
});
export async function requireUser(): Promise<Auth> {
  const a = await getAuth();
  if (!a) { const had = (await cookies()).get(COOKIE)?.value; const path = (await headers()).get("x-pathname") ?? ""; redirect(`/login?${had ? "reason=expired&" : ""}next=${encodeURIComponent(path)}`); }
  return a;
}
export async function requireTenant(...any: Perm[]): Promise<TenantAuth> {
  const a = await requireUser();
  if (!a.workspace || !a.membership) redirect("/workspaces");
  if (a.workspace.mode === "blocked") redirect("/workspaces?reason=closed");
  if (any.length && !any.some((p) => a.membership!.permissions.includes(p))) redirect("/denied");
  return a as TenantAuth;
}
export async function requirePlatform(...roles: Array<"owner" | "billing" | "support" | "tech">): Promise<Auth> {
  const a = await requireUser();
  if (!a.user.platformRole || (a.user.platformRole !== "owner" && roles.length && !roles.includes(a.user.platformRole as never))) redirect("/denied");
  return a;
}
export const can = (a: TenantAuth, p: Perm) => a.membership.permissions.includes(p);
/** Database context for this person: their workspace and, when they are tied to campuses, only those campuses. */
export const dbCtx = (a: TenantAuth) => ({ userId: a.user.id, tenantId: a.workspace.id, campusIds: a.membership.campusIds });
export const isStaffRole = (a: TenantAuth) => !a.membership.permissions.includes("portal.student") && !a.membership.permissions.includes("portal.guardian");
