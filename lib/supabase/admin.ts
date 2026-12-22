import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

/**
 * THE ONLY place the service-role key is read. It bypasses row-level security,
 * so it is confined to this module and used for exactly one job: accepting an
 * invitation (creating the auth user and calling the two service-role-only
 * functions). lib/supabase/service-role.test.ts fails if the key is referenced
 * anywhere else.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set (server only).");
  return createClient<Database>(supabaseEnv().url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
