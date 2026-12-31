import { createHmac } from "node:crypto"; import { run, type Tx } from "./db"; import { enqueue, registerJob } from "./jobs"; import { assertPublicUrl } from "./data-core";
/** Queue an outbound webhook for each active endpoint subscribed to the event (inside the caller's tenant transaction). */
export async function emitEvent(tx: Tx, tenantId: string, event: string, payload: Record<string, unknown>) {
  for (const e of await tx.q<{ id: string }>("select id from webhook_endpoints where active and ($1 = any(events) or events = '{}')", [event])) {
    const d = await tx.one<{ id: string }>("insert into webhook_deliveries(tenant_id, endpoint_id, event, payload) values ($1,$2,$3,$4) returning id", [tenantId, e.id, event, JSON.stringify(payload)]);
    await enqueue(tx, "webhook.deliver", { tenantId, id: d.id }, { dedupeKey: `wh:${d.id}`, tenantId, maxAttempts: 6 });
  }
}
registerJob("webhook.deliver", (p) => deliverWebhook(String(p.tenantId), String(p.id)));
/** One delivery attempt. Throws on failure so the job runner retries with back-off. */
export async function deliverWebhook(tenantId: string, id: string): Promise<void> {
  const d = await run({ tenantId }, (tx) => tx.maybe<{ url: string; secret: string; event: string; payload: unknown; status: string }>("select e.url, e.secret, d.event, d.payload, d.status from webhook_deliveries d join webhook_endpoints e on e.id=d.endpoint_id and e.tenant_id=d.tenant_id where d.id=$1", [id]));
  if (!d || d.status === "delivered") return;
  const body = JSON.stringify({ event: d.event, data: d.payload, delivered_at: new Date().toISOString() }); let code = 0, err: string | null = null;
  try { await assertPublicUrl(d.url); /* DNS may have changed since the endpoint was saved */ const r = await fetch(d.url, { method: "POST", redirect: "manual", headers: { "content-type": "application/json", "x-campusrun-signature": createHmac("sha256", d.secret).update(body).digest("hex") }, body, signal: AbortSignal.timeout(10_000) }); code = r.status; if (!r.ok) err = `HTTP ${r.status}`; } catch (e) { err = e instanceof Error ? e.message : "network error"; }
  await run({ tenantId }, (tx) => tx.exec("update webhook_deliveries set attempts=attempts+1, response_code=$2, last_error=$3, status=$4 where id=$1", [id, code || null, err, err ? "failed" : "delivered"]));
  if (err) throw new Error(err);
}
