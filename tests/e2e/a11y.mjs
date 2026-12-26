import { AxeBuilder } from "@axe-core/playwright"; import { execSync } from "node:child_process";
import { done, launch, owner, step } from "./helpers.mjs";
const db = owner(); await db.connect(); await db.query("delete from rate_limits"); const { browser } = await launch(); const PW = "Demo-Pass-123", D = `a11y${Date.now()}`;
execSync("npx tsx scripts/seed-demo.ts", { env: { ...process.env, DEMO_SLUG: D, APP_ENV: "staging", DATABASE_URL: process.env.DATABASE_URL }, stdio: "pipe" });
const sec = (await db.query("select s.id from sections s join tenants t on t.id=s.tenant_id where t.slug=$1 limit 1", [D])).rows[0].id; const stu = (await db.query("select s.id from students s join tenants t on t.id=s.tenant_id where t.slug=$1 limit 1", [D])).rows[0].id;
const PUBLIC = [`/apply/${D}`, "/solutions", "/add-ons", "/help", "/updates", "/", "/features", "/pricing", "/demo", "/contact", "/login", "/signup", "/forgot", "/legal/terms"];
const STAFF = ["/app", "/app/setup", "/app/admissions", "/app/admissions/new", "/app/students", `/app/students/${stu}`, "/app/academics", "/app/r/regulations", "/app/r/regulations/new", "/app/r/courses", "/app/teaching", `/app/teaching/sections/${sec}`, "/app/teaching/timetable", `/app/exams/marks/${sec}`, "/app/exams", "/app/fees", `/app/fees/${stu}`, "/app/people", "/app/people?tab=roles", "/app/billing", "/app/notifications"];
const NEW = ["/app/exams", "/app/campus", "/app/learning", "/app/progression", "/app/reports", "/app/data", "/app/support", "/app/settings", "/app/teaching/timetable", `/app/students/${stu}/id-card`, "/account/profile"];
const STUDENT = ["/app/portal/exams", "/app/portal/learning", "/app/portal", "/app/portal/register", "/app/portal/timetable", "/app/portal/attendance", "/app/portal/results", "/app/portal/dues", "/app/portal/requests"];
async function scan(page, path, vp) { const r = await page.goto(path); if (r.status() >= 400) throw new Error(`${path} → ${r.status()}`); await page.waitForLoadState("networkidle").catch(() => {});
  const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze(); const bad = res.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.nodes[0].target.join(" ")}`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (bad.length) throw new Error(`${path} @${vp}: ${bad.join(" | ")}`); if (vp === "phone" && overflow > 2) throw new Error(`${path} @phone: horizontal overflow ${overflow}px`); }
const mkctx = async (size, dark) => { const c = await browser.newContext({ baseURL: process.env.E2E_BASE ?? "http://localhost:3100", viewport: size }); if (dark) await c.addCookies([{ name: "theme", value: "dark", url: process.env.E2E_BASE ?? "http://localhost:3100" }]); return c; };
for (const [vp, size, dark] of [["desktop", { width: 1280, height: 900 }, false], ["phone", { width: 375, height: 760 }, false], ["dark", { width: 1280, height: 900 }, true]]) {
  console.log(vp.toUpperCase());
  const anon = await (await mkctx(size, dark)).newPage();
  for (const p of PUBLIC) await step(`public ${p}`, () => scan(anon, p, vp));
  for (const [who, list] of [["owner", [...STAFF, ...NEW]], ["student1", STUDENT]]) { const pg = await (await mkctx(size, dark)).newPage(); await pg.goto("/login"); await pg.fill("#email", `${who}@${D}.test`); await pg.fill("#password", PW); await pg.click("button[type=submit]"); await pg.waitForURL(/\/app/);
    for (const p of list) await step(`${who} ${p}`, () => scan(pg, p, vp)); }
}
await browser.close(); await db.end(); done();
