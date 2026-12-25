import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { type Q, many, one } from '../db';
import { AppError } from '../db';
import { randomToken, sha256 } from '../crypto';
import { audit } from '../audit';

export const EVENTS = ['bill.certify', 'bill.submit', 'invoice.create', 'receipt.create', 'po.approve', 'variation.approve', 'variation.apply', 'project.close', 'tender.award', 'report.verify', 'grn.create'];

// ---- API keys ----------------------------------------------------------------------------------
export async function createApiKey(q: Q, orgId: string, userId: string, name: string) {
  if (name.trim().length < 2) throw new AppError('Give the key a name so you can recognise it later.', 'name');
  const key = 'bl_' + randomToken(24);
  await q.query('insert into api_keys(org_id, name, prefix, key_hash, created_by) values ($1,$2,$3,$4,$5)', [orgId, name.trim(), key.slice(0, 8), sha256(key), userId]);
  await audit(q, { orgId, actorId: userId, action: 'apikey.create', detail: { name } });
  return key;            // shown to the user once; only the hash is stored
}
export async function authenticateKey(q: Q, token: string) {
  if (!/^bl_[A-Za-z0-9_-]{20,}$/.test(token)) return null;
  const k = await one<any>(q, `select * from api_keys where key_hash = $1 and revoked_at is null`, [sha256(token)]);
  if (k) await q.query('update api_keys set last_used_at = now() where id = $1', [k.id]);
  return k;
}

// ---- outbound webhooks ---------------------------------------------------------------------------
/** Block non-public targets so a tenant cannot make the server call internal services (SSRF). */
export async function assertPublicUrl(raw: string, allowHttp = process.env.NODE_ENV !== 'production') {
  let u: URL; try { u = new URL(raw); } catch { throw new AppError('Enter a full URL such as https://example.com/hooks.', 'url'); }
  if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) throw new AppError('Webhook URLs must use https.', 'url');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => [])).map(a => a.address);
  if (addrs.length === 0) throw new AppError('That host could not be resolved.', 'url');
  const priv = (a: string) => /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a) || a === '::1' || /^f[cd]/i.test(a) || /^fe80/i.test(a);
  if (!allowHttp && addrs.some(priv)) throw new AppError('Webhook URLs must point to a public address.', 'url');
  return u.toString();
}
export async function addEndpoint(q: Q, orgId: string, userId: string, url: string, events: string[]) {
  const clean = await assertPublicUrl(url); const secret = 'whsec_' + randomToken(24);
  const ev = events.filter(e => EVENTS.includes(e)); 
  await q.query('insert into webhook_endpoints(org_id, url, secret, events) values ($1,$2,$3,$4)', [orgId, clean, secret, ev.length ? ev : ['*']]);
  await audit(q, { orgId, actorId: userId, action: 'webhook.endpoint_add', detail: { url: clean } });
  return secret;
}
/** Queue one delivery per matching, active endpoint. Called from the audit writer, in the same transaction as the change. */
export async function emitEvent(q: Q, orgId: string, event: string, payload: Record<string, unknown>) {
  const eps = await many<any>(q, `select id from webhook_endpoints where org_id = $1 and active and ('*' = any(events) or $2 = any(events))`, [orgId, event]);
  for (const e of eps) await q.query('insert into webhook_deliveries(org_id, endpoint_id, event, payload) values ($1,$2,$3,$4)', [orgId, e.id, event, JSON.stringify({ event, at: new Date().toISOString(), data: payload })]);
}
export const signBody = (secret: string, ts: string, body: string) => crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');

/** Deliver due webhooks with bounded retries and backoff. Returns counts. */
export async function deliverDue(q: Q, fetcher: typeof fetch = fetch) {
  const due = await many<any>(q, `select d.*, e.url, e.secret from webhook_deliveries d join webhook_endpoints e on e.id = d.endpoint_id
     where d.status = 'queued' and d.attempts < 6 and (d.last_attempt_at is null or d.last_attempt_at < now() - (power(2, d.attempts) * interval '30 seconds')) order by d.created_at limit 20`);
  let ok = 0, failed = 0;
  for (const d of due) {
    const body = JSON.stringify(d.payload); const ts = String(Math.floor(Date.now() / 1000));
    try {
      await assertPublicUrl(d.url);
      const r = await fetcher(d.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Buildline-Event': d.event, 'X-Buildline-Delivery': d.id, 'X-Buildline-Timestamp': ts, 'X-Buildline-Signature': signBody(d.secret, ts, body) }, body, signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await q.query(`update webhook_deliveries set status='delivered', attempts=attempts+1, response_code=$2, delivered_at=now(), last_attempt_at=now(), last_error=null where id=$1`, [d.id, r.status]); ok++;
    } catch (e) {
      await q.query(`update webhook_deliveries set attempts=attempts+1, last_attempt_at=now(), last_error=$2, status = case when attempts+1 >= 6 then 'failed' else 'queued' end where id=$1`, [d.id, (e as Error).message.slice(0, 200)]); failed++;
    }
  }
  return { ok, failed };
}
