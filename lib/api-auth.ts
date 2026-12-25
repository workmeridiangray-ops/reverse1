import { NextResponse } from "next/server"; import { asSystem, run, type Tx } from "./db"; import { hashKey } from "./data-actions"; import { rateLimit } from "./ratelimit";
/** Bearer-key authentication for /api/v1. Keys are stored hashed, scoped, revocable and rate-limited; every request runs inside the key's tenant (RLS). */
export async function withApiKey(req: Request, scope: string, fn: (tx: Tx, url: URL) => Promise<unknown>) {
  const m = /^Bearer (crk_[\w-]{20,})$/.exec(req.headers.get("authorization") ?? ""); if (!m) return NextResponse.json({ error: "missing or malformed API key" }, { status: 401 });
  const k = await asSystem((tx) => tx.maybe<{ id: string; tenant_id: string; scopes: string[]; status: string }>("select k.id, k.tenant_id, k.scopes, t.status from api_keys k join tenants t on t.id=k.tenant_id where k.key_hash=$1 and k.revoked_at is null", [hashKey(m[1]!)]));
  if (!k) return NextResponse.json({ error: "invalid or revoked API key" }, { status: 401 }); if (!k.scopes.includes(scope)) return NextResponse.json({ error: `this key lacks the ${scope} scope` }, { status: 403 }); if (k.status === "closed") return NextResponse.json({ error: "workspace closed" }, { status: 403 });
  try { await rateLimit(`api:${k.id}`, 120, 60); } catch { return NextResponse.json({ error: "rate limit exceeded (120 requests/minute)" }, { status: 429, headers: { "retry-after": "60" } }); }
  const url = new URL(req.url); const data = await run({ tenantId: k.tenant_id }, async (tx) => { await tx.exec("update api_keys set last_used_at=now() where id=$1", [k.id]); return fn(tx, url); }); return NextResponse.json(data, { headers: { "cache-control": "private, no-store" } });
}
export function pageOf(url: URL) { const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 50) || 50, 1), 200); const offset = Math.max(Number(url.searchParams.get("offset") ?? 0) || 0, 0); return { limit, offset }; }
