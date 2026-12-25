import type { Tx } from "./db";
export interface Actor { userId?: string; name?: string }
const SECRET = /password|secret|token|key_hash|totp|authorization/i;
const redact = (v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET.test(k) ? "[redacted]" : x]));
export async function audit(tx: Tx, tenantId: string, actor: Actor, action: string, entity?: string, entityId?: string, detail: Record<string, unknown> = {}, reason?: string) {
  await tx.exec(`insert into audit_log(tenant_id, actor_id, actor_name, action, entity, entity_id, reason, detail) values ($1,$2,$3,$4,$5,$6,$7,$8)`, [tenantId, actor.userId ?? null, actor.name ?? null, action, entity ?? null, entityId ?? null, reason ?? null, JSON.stringify(redact(detail))]);
}
export async function platformAudit(tx: Tx, actor: Actor, action: string, o: { tenantId?: string; entity?: string; entityId?: string; reason?: string; detail?: Record<string, unknown> } = {}) {
  await tx.exec(`insert into platform_audit(actor_id, actor_label, tenant_id, action, entity, entity_id, reason, detail) values ($1,$2,$3,$4,$5,$6,$7,$8)`, [actor.userId ?? null, actor.name ?? null, o.tenantId ?? null, action, o.entity ?? null, o.entityId ?? null, o.reason ?? null, JSON.stringify(redact(o.detail ?? {}))]);
}
