import "server-only";
import { headers } from "next/headers";
/** Public address for links. Set APP_URL in production so links never depend on the request's Host header. */
export async function appUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}
