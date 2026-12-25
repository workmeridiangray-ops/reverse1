import { createHash } from "node:crypto";

/**
 * A short hash identifying the caller for rate limiting. x-real-ip is set by the platform
 * proxy; failing that we take the LAST x-forwarded-for entry (the one our own proxy added;
 * earlier entries are whatever the client claimed). The address is hashed, never stored.
 * A global bucket backs this up, so a spoofed header cannot buy unlimited attempts.
 */
export function clientKey(h: { realIp: string | null; forwardedFor: string | null }): string {
  const last = h.forwardedFor?.split(",").map((s) => s.trim()).filter(Boolean).at(-1);
  const ip = h.realIp?.trim() || last || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}
