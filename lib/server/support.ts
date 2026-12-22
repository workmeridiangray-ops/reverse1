import "server-only";
import { plat, tx, UserError } from "./db";
import { audit, auditPlat } from "./audit";
import { notifyPerm } from "./notify";

/** Platform roles that may request and use a support view. */
export const SUPPORT_ROLES = ["support", "owner"];
export type Grant = { accessId: string; companyId: string; name: string; status: string; slug: string; demo: boolean; until: Date; reason: string };
/** The approved request behind a support session, checked on every page load so ending or expiry takes effect at once. */
export async function activeGrant(accessId: string, userId: string): Promise<Grant | null> {
  const r = (await plat(`select s.id, s.company_id, s.expires_at, s.reason, c.name, c.status, c.slug, c.demo from support_access s join companies c on c.id=s.company_id join users u on u.id=s.requested_by
    where s.id=$1 and s.requested_by=$2 and s.status='approved' and s.expires_at > now() and not u.suspended and u.platform_role = any($3::text[])`, [accessId, userId, SUPPORT_ROLES])).rows[0];
  return r ? { accessId: r.id, companyId: r.company_id, name: r.name, status: r.status, slug: r.slug, demo: r.demo, until: r.expires_at, reason: r.reason } : null;
}
export async function enterWorkspace(sessionId: string, user: { id: string; email: string }, accessId: string) {
  const g = await activeGrant(accessId, user.id); if (!g) throw new UserError("This access is not approved, has ended, or belongs to someone else. Send a new request.", "denied");
  const first = await tx(async (c) => {
    const s = await c.query("update sessions set support_access_id=$2 where id=$1 and user_id=$3 and revoked_at is null returning id", [sessionId, accessId, user.id]); if (!s.rowCount) throw new UserError("Your sign-in expired. Sign in again.", "expired");
    const f = await c.query("update support_access set entered_at=now() where id=$1 and entered_at is null returning id", [accessId]);
    await audit(c, { userId: user.id, companyId: g.companyId, label: user.email }, "support.enter", "support_access", accessId, { until: g.until }, g.reason); return !!f.rowCount;
  });
  if (first) await notifyPerm(g.companyId, "admin.users", "Platform support opened your workspace", "/app/settings", `View only, until the approved time ends. Reason: ${g.reason}`);
  return g;
}
/** Leaving keeps the approval, so support can come back until it runs out. */
export async function leaveWorkspace(sessionId: string, user: { id: string; email: string }) {
  const r = (await plat("update sessions s set support_access_id=null from support_access a where s.id=$1 and a.id=s.support_access_id returning a.id, a.company_id", [sessionId])).rows[0];
  if (r) await auditPlat({ userId: user.id, companyId: r.company_id, label: user.email }, "support.leave", "support_access", r.id);
}
/** The company ends access early. Sessions stay bound to it, so their next request says the access ended instead of opening another workspace. */
export async function endAccess(companyId: string, by: { userId: string; label?: string }, accessId: string) {
  const r = await plat("update support_access set status='ended', ended_at=now(), ended_by=$3 where id=$1 and company_id=$2 and status='approved' and expires_at > now() returning id", [accessId, companyId, by.userId]);
  if (!r.rowCount) throw new UserError("That access has already ended.", "conflict");
  await auditPlat({ userId: by.userId, companyId, label: by.label }, "support_access.ended", "support_access", accessId);
}
export async function logView(g: Grant, user: { id: string; email: string }, path: string) {
  await auditPlat({ userId: user.id, companyId: g.companyId, label: user.email }, "support.view", "support_access", g.accessId, { path: path.slice(0, 200) });
}
