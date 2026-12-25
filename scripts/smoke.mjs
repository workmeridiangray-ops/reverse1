/**
 * Browser smoke + accessibility check against a running dev server and the
 * seeded local database:  npm run dev  &&  node scripts/smoke.mjs
 *
 * For every role it signs in, visits that role's screens, and fails on:
 *   - any WCAG 2.1 A/AA violation reported by axe-core
 *   - any page error / console error
 *   - landing somewhere other than the expected route (role routing)
 */
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const PASSWORD = "tendwell-demo-pass";
const A = "a2000000-0000-4000-8000-000000000001";

const PLAN = [
  ["desk@cedarlane.test", ["/reception", "/patients", `/patients/${A}`, `/patients/${A}/edit`, "/patients/new", "/appointments", "/appointments/new",
    "/appointments/a3000000-0000-4000-8000-000000000008", "/appointments/requests", "/billing", "/billing/new", "/billing/a6000000-0000-4000-8000-000000000001", "/billing/refunds", "/messages", "/messages/fb000000-0000-4000-8000-000000000001"]],
  ["dr.okafor@cedarlane.test", ["/doctor", "/doctor/notes/a4000000-0000-4000-8000-000000000001", "/doctor/notes/a4000000-0000-4000-8000-000000000002",
    "/doctor/notes/a4000000-0000-4000-8000-000000000003", "/doctor/notes/a4000000-0000-4000-8000-000000000002/prescribe", "/doctor/ranges", "/appointments", "/messages", "/messages/fb000000-0000-4000-8000-000000000002"]],
  ["admin@cedarlane.test", ["/admin", "/admin/audit", "/admin/lab", "/admin/analytics", "/admin/analytics?days=7", "/admin/invitations", "/billing/refunds", "/messages"]],
  ["lab@cedarlane.test", ["/lab", "/lab/orders/a9000000-0000-4000-8000-000000000002", "/lab/orders/a9000000-0000-4000-8000-000000000003"]],
  ["pharmacy@cedarlane.test", ["/pharmacy", "/pharmacy/stock", "/pharmacy/stock/d2000000-0000-4000-8000-000000000001",
    "/pharmacy/dispense/a5000000-0000-4000-8000-000000000001", "/pharmacy/dispense/a5000000-0000-4000-8000-000000000003"]],
  ["amal.haddad@patient.test", ["/me", "/me/request", "/me/details", "/me/messages", "/me/messages/new", "/me/messages/fb000000-0000-4000-8000-000000000001"]],
];
// Role routing: these must bounce to the role's home.
const FORBIDDEN = [
  ["amal.haddad@patient.test", "/reception", "/me"],
  ["amal.haddad@patient.test", "/messages", "/me"],
  ["amal.haddad@patient.test", "/admin/invitations", "/me"],
  ["desk@cedarlane.test", "/admin/invitations", "/reception"],
  ["lab@cedarlane.test", "/messages", "/lab"],
  ["pharmacy@cedarlane.test", "/messages", "/pharmacy"],
  ["dr.okafor@cedarlane.test", "/billing/refunds", "/doctor"],
  ["desk@cedarlane.test", "/me/messages", "/reception"],
  ["dr.okafor@cedarlane.test", "/billing", "/doctor"],
  ["lab@cedarlane.test", "/patients", "/lab"],
  ["desk@cedarlane.test", "/admin", "/reception"],
  ["desk@cedarlane.test", "/lab", "/reception"],
  ["admin@cedarlane.test", "/lab", "/admin"],
  ["admin@cedarlane.test", "/pharmacy", "/admin"],
  ["lab@cedarlane.test", "/doctor", "/lab"],
  ["pharmacy@cedarlane.test", "/lab", "/pharmacy"],
  ["amal.haddad@patient.test", "/lab", "/me"],
  ["dr.okafor@cedarlane.test", "/lab", "/doctor"],
  ["dr.okafor@cedarlane.test", "/pharmacy/stock", "/doctor"],
  ["dr.okafor@cedarlane.test", "/appointments/requests", "/doctor"],
  ["desk@cedarlane.test", "/pharmacy", "/reception"],
  ["desk@cedarlane.test", "/admin/analytics", "/reception"],
  ["amal.haddad@patient.test", "/admin/analytics", "/me"],
  ["amal.haddad@patient.test", "/pharmacy/stock", "/me"],
  ["lab@cedarlane.test", "/me", "/lab"],
  ["pharmacy@cedarlane.test", "/me/request", "/pharmacy"],
  ["desk@cedarlane.test", "/doctor/ranges", "/reception"],
  ["admin@cedarlane.test", "/doctor/ranges", "/admin"],
  ["lab@cedarlane.test", "/admin/lab", "/lab"],
];

let failures = 0;
const browser = await chromium.launch();
async function signedIn(email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("404") && errors.push(m.text()));
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("main button[type=submit]")]);
  return { ctx, page, errors };
}

for (const [email, paths] of PLAN) {
  const { ctx, page, errors } = await signedIn(email);
  for (const path of paths) {
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    const landed = new URL(page.url()).pathname;
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).disableRules(["region"]).analyze();
    const bad = axe.violations;
    const ok = landed === path.split("?")[0] && bad.length === 0 && errors.length === 0;
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${email.padEnd(28)} ${path}${landed !== path ? `  -> landed on ${landed}` : ""}`);
    for (const v of bad) console.log(`        axe ${v.impact}: ${v.id} - ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.target}`);
    for (const e of errors.splice(0)) console.log(`        error: ${e.replace(/apikey=[^&'\s]+/g, "apikey=…").slice(0, 300)}`);
  }
  await ctx.close();
}
for (const [email, path, home] of FORBIDDEN) {
  const { ctx, page } = await signedIn(email);
  await page.goto(`${BASE}${path}`);
  const landed = new URL(page.url()).pathname;
  const ok = landed === home;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${email.padEnd(28)} ${path} redirected to ${landed}`);
  await ctx.close();
}
// Signed out: everything goes to login.
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`${BASE}/patients`);
  const ok = new URL(page.url()).pathname === "/login";
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  signed out                   /patients redirected to login`);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  if (axe.violations.length) { failures++; console.log("FAIL  login page axe", axe.violations.map((v) => v.id)); }
  // The public invitation page (an unknown link) must render and be accessible without signing in.
  await page.goto(`${BASE}/invite/${"x".repeat(43)}`, { waitUntil: "networkidle" });
  const inviteOk = new URL(page.url()).pathname.startsWith("/invite/") && (await page.locator("main").innerText()).includes("isn't valid");
  const inviteAxe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  if (!inviteOk || inviteAxe.violations.length) { failures++; console.log("FAIL  /invite (unknown link)", inviteAxe.violations.map((v) => v.id)); }
  else console.log("PASS  signed out                   /invite/<unknown> shows a clear message");
  await ctx.close();
}
await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke and accessibility checks passed");
process.exit(failures ? 1 : 0);
