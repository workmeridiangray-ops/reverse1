/** Central, validated configuration. Nothing else reads process.env directly. */
/** Production unless APP_ENV=staging is set explicitly (staging/e2e may use the log mailer and the payment simulator). */
const isProd = () => process.env.NODE_ENV === "production" && process.env.APP_ENV !== "staging";
function need(name: string, dev?: string): string {
  const v = process.env[name];
  if (v) return v;
  if (!isProd() && dev !== undefined) return dev;
  throw new Error(`Missing required environment variable ${name}`);
}
export const env = {
  get isProd() { return isProd(); },
  get appUrl() { return need("APP_URL", "http://localhost:3000").replace(/\/$/, ""); },
  get secret() { const s = need("APP_SECRET", "dev-only-secret-do-not-use-in-production-0123456789"); if (isProd() && s.length < 32) throw new Error("APP_SECRET must be at least 32 characters"); return s; },
  get databaseUrl() { return need("DATABASE_URL", "postgresql://campusrun_app:app@127.0.0.1:5432/campusrun"); },
  get paymentMode(): "razorpay" | "test" {
    const m = process.env.PAYMENT_MODE ?? (isProd() ? "razorpay" : "test");
    if (m !== "razorpay" && m !== "test") throw new Error("PAYMENT_MODE must be razorpay or test");
    if (m === "test" && isProd()) throw new Error("PAYMENT_MODE=test is not allowed in production");
    return m;
  },
  get razorpay() { return { keyId: need("RAZORPAY_KEY_ID"), keySecret: need("RAZORPAY_KEY_SECRET"), webhookSecret: need("RAZORPAY_WEBHOOK_SECRET") }; },
  get emailMode(): "brevo" | "log" { const m = process.env.EMAIL_MODE ?? (isProd() ? "brevo" : "log"); if (m !== "brevo" && m !== "log") throw new Error("EMAIL_MODE must be brevo or log"); return m; },
  get brevoKey() { return need("BREVO_API_KEY"); },
  get emailFrom() { return { address: process.env.EMAIL_FROM_ADDRESS ?? "no-reply@campusrun.local", name: process.env.EMAIL_FROM_NAME ?? "CampusRun" }; },
  get jobsSecret() { return need("JOBS_SECRET", "dev-jobs-secret"); },
  get uploadDir() { return process.env.UPLOAD_DIR ?? "./uploads"; },
  get maxUploadBytes() { return Number(process.env.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024); },
};
