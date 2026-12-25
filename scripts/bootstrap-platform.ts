/* Idempotent. Creates the plan catalogue (if empty) and, if PLATFORM_OWNER_EMAIL/PASSWORD are set, the first platform owner.
   Prices are launch DEFAULTS (paise) — a business decision; change via new plan versions, history is preserved. */
import { asSystem, pool } from "../lib/db";
import { hashPassword } from "../lib/crypto";
const PLANS = [
  { code: "starter", name: "Starter", description: "Single-campus colleges getting started.", sort: 1, month: 1_499_900, year: 14_999_000, students: 1000, users: 25, campuses: 1, storage: 10_240, features: ["Email support"] },
  { code: "growth", name: "Growth", description: "Growing colleges and small universities.", sort: 2, month: 3_999_900, year: 39_999_000, students: 5000, users: 100, campuses: 3, storage: 102_400, features: ["Priority email support", "API and webhooks"] },
  { code: "university", name: "University", description: "Multi-campus universities.", sort: 3, month: 8_999_900, year: 89_999_000, students: 25000, users: 500, campuses: 10, storage: 512_000, features: ["Priority support", "API and webhooks"] },
];
async function main() {
  await asSystem(async (tx) => {
    for (const p of PLANS) {
      const row = await tx.one<{ id: string }>("insert into plans(code, name, description, sort) values ($1,$2,$3,$4) on conflict (code) do update set name=excluded.name returning id", [p.code, p.name, p.description, p.sort]);
      if (!(await tx.maybe("select 1 from plan_versions where plan_id=$1", [row.id]))) await tx.exec("insert into plan_versions(plan_id, version, effective_from, price_month_minor, price_year_minor, max_students, max_users, max_campuses, max_storage_mb, features) values ($1,1,current_date,$2,$3,$4,$5,$6,$7,$8)", [row.id, p.month, p.year, p.students, p.users, p.campuses, p.storage, p.features]);
    }
    const email = process.env.PLATFORM_OWNER_EMAIL?.toLowerCase(), pw = process.env.PLATFORM_OWNER_PASSWORD;
    if (email && pw) {
      if (pw.length < 12) throw new Error("PLATFORM_OWNER_PASSWORD must be at least 12 characters");
      if (await tx.maybe("select 1 from users where email=$1", [email])) await tx.exec("update users set platform_role='owner' where email=$1", [email]);
      else await tx.exec("insert into users(email, full_name, password_hash, email_verified_at, platform_role) values ($1,'Platform Owner',$2, now(), 'owner')", [email, await hashPassword(pw)]);
      console.log(`platform owner ready: ${email}`);
    } else console.log("PLATFORM_OWNER_EMAIL/PASSWORD not set; no platform owner created");
    console.log("plan catalogue ready");
  });
  await pool().end();
}
main().catch((e) => { console.error(e); process.exit(1); });
