import type { Tx } from "./db";
/** Remembers the last records a user opened (own history only, 12 kept). Failure here must never break the page, so callers ignore its result. */
export async function trackRecent(tx: Tx, tenantId: string, userId: string, href: string, label: string) {
  if (!href.startsWith("/app/")) return; await tx.exec("insert into recent_items(tenant_id, user_id, href, label, at) values ($1,$2,$3,$4,now()) on conflict (tenant_id, user_id, href) do update set at=now(), label=excluded.label", [tenantId, userId, href, label.slice(0, 120)]);
  await tx.exec("delete from recent_items where user_id=$1 and tenant_id=$2 and href not in (select href from recent_items where user_id=$1 and tenant_id=$2 order by at desc limit 12)", [userId, tenantId]);
}
