import type { Tx } from "./db";
import { asSystem } from "./db";
export type JobHandler = (payload: Record<string, unknown>, tx: Tx) => Promise<void>;
const handlers = new Map<string, JobHandler>();
export function registerJob(kind: string, h: JobHandler) { handlers.set(kind, h); }
export async function enqueue(tx: Tx, kind: string, payload: Record<string, unknown>, o: { dedupeKey?: string; tenantId?: string; delaySec?: number; maxAttempts?: number } = {}) {
  await tx.exec(`insert into jobs(kind, tenant_id, payload, dedupe_key, run_at, max_attempts) values ($1,$2,$3,$4, now() + ($5 || ' seconds')::interval, $6) on conflict (dedupe_key) do nothing`,
    [kind, o.tenantId ?? null, JSON.stringify(payload), o.dedupeKey ?? null, String(o.delaySec ?? 0), o.maxAttempts ?? 5]);
}
const backoffSec = (n: number) => Math.min(3600, 30 * 2 ** (n - 1));
/** Claim and run due jobs (SKIP LOCKED, safe for many workers). Failures retry with exponential back-off, then become `dead`. */
export async function runDueJobs(limit = 20): Promise<{ done: number; failed: number }> {
  let done = 0, failed = 0;
  for (let i = 0; i < limit; i++) {
    const job = await asSystem((tx) => tx.maybe<{ id: string; kind: string; payload: Record<string, unknown>; attempts: number; max_attempts: number }>(
      `update jobs set status='running', attempts=attempts+1, locked_until=now()+interval '5 minutes'
       where id=(select id from jobs where (status in ('queued','failed') and run_at<=now()) or (status='running' and locked_until<now()) order by run_at limit 1 for update skip locked)
       returning id, kind, payload, attempts, max_attempts`));
    if (!job) break;
    try {
      const h = handlers.get(job.kind); if (!h) throw new Error(`no handler for job kind ${job.kind}`);
      await asSystem(async (tx) => { await h(job.payload, tx); });
      await asSystem((tx) => tx.exec(`update jobs set status='done', finished_at=now(), last_error=null where id=$1`, [job.id])); done++;
    } catch (e) {
      failed++; const dead = job.attempts >= job.max_attempts;
      await asSystem((tx) => tx.exec(`update jobs set status=$2, last_error=$3, run_at=now()+($4 || ' seconds')::interval where id=$1`, [job.id, dead ? "dead" : "failed", e instanceof Error ? e.message.slice(0, 500) : "unknown", String(backoffSec(job.attempts))]));
    }
  }
  return { done, failed };
}
