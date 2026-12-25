import type { Tx } from "./db";
export async function notifyUser(tx: Tx, tenantId: string, userId: string, title: string, body?: string, link?: string) { await tx.exec("insert into notifications(tenant_id, user_id, title, body, link) values ($1,$2,$3,$4,$5)", [tenantId, userId, title, body ?? null, link ?? null]); }
export async function notifyPerm(tx: Tx, tenantId: string, perm: string, title: string, body?: string, link?: string) {
  await tx.exec(`insert into notifications(tenant_id, user_id, title, body, link) select $1, m.user_id, $3, $4, $5 from memberships m join roles r on r.id=m.role_id and r.tenant_id=m.tenant_id where m.tenant_id=$1 and m.status='active' and $2 = any(r.permissions)`, [tenantId, perm, title, body ?? null, link ?? null]);
}
