import "server-only";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { clientKey } from "./client-key";

/** Placeholder limits: generous for a person, tiny for a script. */
export const INVITE_LIMIT_PER_CLIENT = 20;
export const INVITE_LIMIT_GLOBAL = 300;
export const INVITE_WINDOW_SECONDS = 600;

/**
 * Call before looking up or accepting an invitation on the public page. Returns false when this
 * caller (or everybody together) has made too many attempts in the last ten minutes.
 * Fails closed: if the limiter itself errors, the attempt is refused.
 */
export async function invitePermitted(admin: SupabaseClient<Database>): Promise<boolean> {
  const h = await headers();
  const key = clientKey({ realIp: h.get("x-real-ip"), forwardedFor: h.get("x-forwarded-for") });
  for (const [bucket, limit] of [[`client:${key}`, INVITE_LIMIT_PER_CLIENT], ["global:invite", INVITE_LIMIT_GLOBAL]] as const) {
    const { data, error } = await admin.rpc("allow_invite_attempt", { p_bucket: bucket, p_limit: limit, p_window_seconds: INVITE_WINDOW_SECONDS });
    if (error || data !== true) return false;
  }
  return true;
}

export const THROTTLED_MESSAGE = "Too many attempts. Please wait a few minutes and try again.";
