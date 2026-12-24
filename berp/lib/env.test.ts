import { expect, test } from "vitest";
import { checkEnv } from "./env";

test("reports missing required settings and flags optional features", () => {
  expect(checkEnv({}).problems).toHaveLength(2);
  const ok = checkEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k", CRON_SECRET: "0123456789abcdef" });
  expect(ok).toMatchObject({ ok: true, optional: { serviceRole: false, cronSecret: true, razorpay: false } });
  expect(checkEnv({ NEXT_PUBLIC_SUPABASE_URL: "x.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k" }).problems[0]).toMatch(/https/);
  expect(checkEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://x", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k", CRON_SECRET: "short" }).problems[0]).toMatch(/16/);
});
