import { checkEnv } from "@/lib/env";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/** Liveness + readiness: 200 only when configuration is complete and the database answers. Reveals no secrets. */
export async function GET() {
  const env = checkEnv();
  if (!env.ok) return Response.json({ ok: false, config: "incomplete", problems: env.problems.map((p) => p.split(" ")[0]) }, { status: 503 });
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { error } = await sb.from("plans").select("code").limit(1);
    if (error) throw error;
  } catch { return Response.json({ ok: false, database: "unreachable" }, { status: 503 }); }
  return Response.json({ ok: true, features: env.optional });
}
