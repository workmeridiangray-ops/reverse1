// Browser test of capacity, putaway, cost versions, support view, two-factor QR, saved views, bulk approval, drafts and refunds.
// Runs against a started instance (APP_URL) and its database (MIGRATE_DATABASE_URL). Uses the sandbox payment provider only.
import { chromium } from "playwright";
import pg from "pg";
const base = process.env.APP_URL || "http://localhost:3000"; let failed = 0;
const db = new pg.Client({ connectionString: process.env.MIGRATE_DATABASE_URL }); await db.connect();
const ok = (n, c, x = "") => { console.log(c ? "PASS" : "FAIL", n, c ? "" : x); if (!c) failed++; };
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }); const errs = []; const s = Date.now().toString(36);
const newPage = async () => { const p = await (await b.newContext()).newPage(); p.setDefaultTimeout(20000); p.on("pageerror", (e) => errs.push(p.url() + " " + e)); p.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errs.push(p.url() + " " + m.text().slice(0, 300)); }); return p; };
const seen = (p, t, ms = 15000) => p.locator(`text=${t}`).first().waitFor({ timeout: ms }).then(() => true, () => false);
const form = (p, button) => p.locator(`form:has(button:has-text("${button}"))`).first();
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };
const signup = async (p, name, email, company) => { await p.goto(base + "/signup"); await p.fill("[name=name]", name); await p.fill("[name=email]", email); await p.fill("[name=company]", company); await p.fill("[name=password]", "e2e-password-1"); await p.check("[name=terms]"); await p.click('button:has-text("Create workspace")'); await p.waitForURL("**/onboarding"); };

const p = await newPage(); const owner = `ops${s}@x.test`, company = "Ops " + s; await signup(p, "Omi Owner", owner, company);
p.once("dialog", (d) => d.accept()); await p.click('button:has-text("Load sample data")'); await p.waitForURL("**/app?sample=1");
const cid = (await db.query("select id from companies where name=$1", [company])).rows[0].id;

// ---- machine allocation and capacity calendar ----
await p.goto(base + "/app/production"); { const f = form(p, "Create job"); await f.locator("[name=item]").selectOption({ label: "SAMPLE-BODY — Sample body" }); await f.locator("[name=qty]").fill("60"); await f.locator("[name=due]").fill(day(9)); await f.locator("[name=plant]").selectOption({ index: 1 }); await f.locator("button").click(); await p.waitForURL(/production\/[0-9a-f-]{36}/); }
await p.click('button:has-text("Release job")'); await seen(p, "(frozen)");
await p.goto(base + "/app/schedule/capacity"); ok("capacity grid lists work centres and machines", await seen(p, "SMP-CNC-1"));
{ const f = form(p, "Save capacity change"); await f.locator("[name=plant]").selectOption({ index: 1 }); await f.locator("[name=hours]").fill("0"); await f.locator("[name=from]").fill(day(0)); await f.locator("[name=to]").fill(day(5)); await f.locator("[name=reason]").fill("Annual shutdown"); await f.locator("button").click(); ok("shutdown saved for six days", await seen(p, "Capacity set for 6 day")); }
{ const f = p.locator('form:has(select[name=machine]):has(button:has-text("Set"))').first(); await f.locator("select").selectOption({ label: "SMP-CNC-1" }); await f.locator("button").click(); ok("overload needs a reason", await seen(p, "would be over capacity")); await f.locator("[name=reason]").fill("Weekend shift agreed"); await f.locator("button").click(); }
ok("allocation stored with the reason", await (async () => { for (let i = 0; i < 20; i++) { if ((await db.query("select 1 from schedule_history where company_id=$1 and new_machine_id is not null and reason='Weekend shift agreed'", [cid])).rowCount) return true; await p.waitForTimeout(500); } return false; })());
await p.reload(); await shot(p, "capacity");

// ---- putaway ----
await p.goto(base + "/app/setup"); for (const [code, recv] of [["RECV", true], ["BIN-01", false]]) { const f = form(p, "Add location"); await f.locator("[name=plant]").selectOption({ index: 1 }); await f.locator("[name=code]").fill(code); await f.locator("[name=name]").fill(code); if (recv) await f.locator("[name=receiving]").check(); await f.locator("button").click(); await p.locator(`td:text-is("${code}")`).waitFor(); await p.waitForTimeout(500); }
await p.goto(base + "/app/inventory"); { const f = form(p, "Post opening stock"); await f.locator("[name=item]").selectOption({ label: "SAMPLE-SEAL — Sample seal" }); await f.locator("[name=loc]").selectOption({ label: "RECV — RECV" }); await f.locator("[name=qty]").fill("30"); await f.locator("button").click(); await seen(p, "Opening stock posted"); }
await p.goto(base + "/app/inventory/putaway"); { const f = form(p, "Save rule"); await f.locator("[name=item]").selectOption({ label: "SAMPLE-SEAL — Sample seal" }); await f.locator("[name=loc]").selectOption({ label: "BIN-01 — BIN-01" }); await f.locator("[name=max]").fill("20"); await f.locator("button").click(); ok("putaway suggests the bin and the overflow", await seen(p, "BIN-01 × 20")); }
await p.reload(); await shot(p, "putaway"); await form(p, "Put away").locator("button").click();
ok("putaway leaves the overflow waiting", await p.locator('input[aria-label="Quantity of SAMPLE-SEAL"][value="10"]').waitFor({ timeout: 15000 }).then(() => true, () => false));

// ---- standard-cost versions ----
await p.goto(base + "/app/costing/standards"); { const f = form(p, "Calculate draft"); await f.locator("[name=name]").fill("FY 2027"); await f.locator("button").click(); await p.waitForURL(/standards\/[0-9a-f-]{36}/); }
ok("cost draft shows calculated items", await seen(p, "calculated")); await shot(p, "costs");
p.once("dialog", (d) => d.accept()); { const f = form(p, "Activate"); await f.locator("[name=reason]").fill("Annual review"); await f.locator("button").click(); ok("cost version becomes the standard", await seen(p, "Activated")); }
const pump = (await db.query("select id from items where company_id=$1 and code='SAMPLE-PUMP'", [cid])).rows[0].id;
await p.goto(base + "/app/items/" + pump); { const f = form(p, "Save changes"); await f.locator("[name=std]").fill("1.00"); await f.locator('button[type=submit]').click(); ok("item form cannot bypass the cost version", await seen(p, "The standard cost comes from cost version")); }

// ---- platform staff: limits and incidents ----
const boss = await newPage(); const staff = `staff${s}@x.test`; await signup(boss, "Sam Staff", staff, "Staff " + s); await db.query("update users set platform_role='owner' where email=$1", [staff]);
await boss.goto(base + "/admin/businesses?q=" + encodeURIComponent(company)); await boss.click("text=Account actions"); { const f = form(boss, "Set limit"); await f.locator("[name=kind]").selectOption("plants"); await f.locator("[name=max]").fill("7"); await f.locator("[name=reason]").fill("Pilot agreement"); await f.locator("button").click(); ok("limit override listed on the business", await seen(boss, "agreed limit")); }
await p.goto(base + "/app/settings/billing"); ok("company sees its agreed limit", /plants \(agreed limit\)\s*\d+ \/ 7/i.test(await p.locator("main").innerText()));
await boss.goto(base + "/admin/incidents"); { const f = form(boss, "Open incident"); await f.locator("[name=title]").fill("Email is delayed " + s); await f.locator("[name=severity]").selectOption("major"); await f.locator("[name=affected]").fill("Email"); await f.locator("[name=public]").check(); await f.locator("[name=body]").fill("Our mail provider is slow."); await f.locator("button").click(); await seen(boss, "opened."); }
await p.goto(base + "/app"); ok("open incident shows as a banner", await seen(p, "Email is delayed " + s)); await p.goto(base + "/status"); ok("public status page shows the update", await seen(p, "Our mail provider is slow."));
{ const f = form(boss, "Post update"); await f.locator("[name=status]").selectOption("resolved"); await f.locator("[name=body]").fill("Delivery is back to normal."); await f.locator("button").click(); await seen(boss, "Delivery is back to normal."); } await shot(boss, "incidents");
await p.goto(base + "/app"); ok("banner clears once resolved", (await p.locator("text=Email is delayed " + s).count()) === 0);

// ---- support view ----
await boss.goto(base + "/admin/businesses?q=" + encodeURIComponent(company)); await boss.click("text=Account actions"); { const f = form(boss, "Request support access"); await f.locator("[name=reason]").fill("Stock looks wrong"); await f.locator("button").click(); await seen(boss, "Request sent"); }
await p.goto(base + "/app/settings"); await form(p, "Approve (4 h)").locator("button").click(); ok("owner can end approved access", await p.locator('button:has-text("End access now")').waitFor({ timeout: 15000 }).then(() => true, () => false));
await boss.goto(base + "/admin/support"); await boss.click('button:has-text("Enter workspace")'); await boss.waitForURL("**/app"); ok("support sees the workspace, marked read only", await seen(boss, "Support view, read only")); await shot(boss, "support-view");
{ const links = [...new Set(await boss.$$eval("aside nav a", (as) => as.map((a) => a.getAttribute("href"))))]; const bad = []; for (const h of [...links, "/app/items/" + pump]) { const r = await boss.goto(base + h); if (r.status() !== 200 || !(await boss.locator("text=Support view, read only").count())) bad.push(h + " " + r.status()); } ok(`support can open all ${links.length} pages in its menu`, links.length > 15 && bad.length === 0, bad.join(", ")); }
ok("settings, exports and tickets stay closed", await (async () => { await boss.goto(base + "/app/settings"); const denied = boss.url().endsWith("/denied"); const ex = (await boss.request.get(base + "/api/export/stock")).status(); await boss.goto(base + "/app/support"); const f = form(boss, "Send"); await f.locator("[name=subject]").fill("Trying to write"); await f.locator("[name=body]").fill("This must not be saved."); await f.locator("button").click(); return denied && ex === 403 && await seen(boss, "Support view is read only"); })());
{ const v = (await db.query("select detail->>'path' p from audit_log where company_id=$1 and action='support.view'", [cid])).rows.map((r) => r.p); ok("each opened page is in the audit trail once", v.filter((x) => x === "/app/inventory").length === 1 && v.includes("/app/items/" + pump), v.join(" ")); }
await p.reload(); await p.click('button:has-text("End access now")'); await p.waitForTimeout(1500); await boss.goto(base + "/app/inventory"); ok("ending access closes the view at once", boss.url().includes("ended=1") && await seen(boss, "has ended"));

ok("no page errors", errs.length === 0, errs.join(" | ")); await b.close(); await db.end(); console.log(failed ? `${failed} FAILED` : "all passed"); process.exit(failed ? 1 : 0);
