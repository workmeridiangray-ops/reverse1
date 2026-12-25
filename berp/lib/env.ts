/** Reads required configuration once and fails with a readable message instead of a cryptic runtime error. */
export type EnvReport = { ok: boolean; problems: string[]; optional: Record<string, boolean> };

export function checkEnv(env: Record<string, string | undefined> = process.env): EnvReport {
  const problems: string[] = [];
  const need = (k: string, hint: string) => { if (!env[k]) problems.push(`${k} is not set (${hint})`); };
  need("NEXT_PUBLIC_SUPABASE_URL", "your Supabase project URL");
  need("NEXT_PUBLIC_SUPABASE_ANON_KEY", "the project's anon key");
  if (env.NEXT_PUBLIC_SUPABASE_URL && !/^https?:\/\//.test(env.NEXT_PUBLIC_SUPABASE_URL)) problems.push("NEXT_PUBLIC_SUPABASE_URL must start with https://");
  if (env.CRON_SECRET && env.CRON_SECRET.length < 16) problems.push("CRON_SECRET must be at least 16 characters");
  return {
    ok: problems.length === 0, problems,
    optional: {
      serviceRole: !!env.SUPABASE_SERVICE_ROLE_KEY, email: !!(env.BREVO_API_KEY && env.EMAIL_FROM), appUrl: !!env.APP_URL, cronSecret: !!env.CRON_SECRET && env.CRON_SECRET.length >= 16,
      razorpay: !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET),
    },
  };
}
