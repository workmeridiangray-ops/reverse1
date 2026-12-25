import { asSystem } from "./db";
import { UserError } from "./errors";
/** Fixed-window limiter in Postgres, so it holds across instances. */
export async function rateLimit(bucket: string, max: number, windowSec: number, message = "Too many attempts. Please wait a few minutes and try again.") {
  const r = await asSystem((tx) => tx.one<{ hits: number }>(`insert into rate_limits(bucket, hits, window_start) values ($1,1,now()) on conflict (bucket) do update set
    hits = case when rate_limits.window_start < now() - ($2 || ' seconds')::interval then 1 else rate_limits.hits + 1 end,
    window_start = case when rate_limits.window_start < now() - ($2 || ' seconds')::interval then now() else rate_limits.window_start end returning hits`, [bucket, String(windowSec)]));
  if (r.hits > max) throw new UserError(message, undefined, "rate_limited");
}
