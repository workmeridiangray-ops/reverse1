import { asSystem, run } from "./db"; import { decrypt } from "./crypto"; import { verifyWebhook, type NormalisedEvent } from "./payments/provider"; import { settleFeePayment } from "./fees";
/** Student-fee payments use the institution's own gateway keys: find the tenant by order id, verify with ITS webhook secret, settle inside that tenant. */
export async function tenantWebhook(raw: string, sig: string, ev: NormalisedEvent): Promise<string | null> {
  if (!ev.orderId) return null;
  const tenant = await asSystem(async (tx) => { const p = await tx.maybe<{ tenant_id: string }>("select tenant_id from fee_payments where provider_order_id=$1", [ev.orderId]); if (!p) return null; const cfg = await tx.maybe<{ webhook_secret_enc: string }>("select webhook_secret_enc from tenant_payment_config where tenant_id=$1", [p.tenant_id]); return cfg && verifyWebhook(decrypt(cfg.webhook_secret_enc), raw, sig) ? p.tenant_id : null; });
  return tenant ? run({ tenantId: tenant }, (tx) => settleFeePayment(tx, tenant, ev)) : null;
}
