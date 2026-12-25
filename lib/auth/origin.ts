/**
 * The address put in invitation links. Taken from configuration (APP_ORIGIN) so a forged
 * Host / X-Forwarded-Host header cannot make an administrator copy a link that points at
 * someone else's site and carries the secret token. Only outside production may it fall
 * back to the request's own host, so local development works without setup.
 */
export type OriginResult = { ok: true; origin: string } | { ok: false; reason: string };

export function resolveOrigin(input: { configured: string | undefined; host: string | null; proto: string | null; production: boolean }): OriginResult {
  const configured = input.configured?.trim();
  if (configured) {
    try {
      const u = new URL(configured);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("protocol");
      return { ok: true, origin: u.origin };
    } catch {
      return { ok: false, reason: "APP_ORIGIN is not a valid web address (for example https://clinic.example.com)." };
    }
  }
  if (input.production) return { ok: false, reason: "The site address is not set. Set APP_ORIGIN (for example https://clinic.example.com) before creating invitations." };
  const proto = input.proto === "https" ? "https" : "http";
  const host = input.host && /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(input.host) ? input.host : "localhost:3000";
  return { ok: true, origin: `${proto}://${host}` };
}
