// Browser test of the two-factor QR code, saved views, bulk approval, form drafts and refunds.
// Runs against a started instance (APP_URL) and its database (MIGRATE_DATABASE_URL). Uses the sandbox payment provider only.
import { chromium } from "playwright";
import pg from "pg";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import crypto from "node:crypto";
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
const totp = (secret) => { const bits = [...secret].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join(""); const key = Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); const t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = crypto.createHmac("sha1", key).update(t).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0"); };
const p = await newPage(); const owner = `off${s}@x.test`, company = "Office " + s; await signup(p, "Omi Owner", owner, company);
p.once("dialog", (d) => d.accept()); await p.click('button:has-text("Load sample data")'); await p.waitForURL("**/app?sample=1");
const cid = (await db.query("select id from companies where name=$1", [company])).rows[0].id;

// ---- two-factor QR ----
await p.goto(base + "/app/profile"); await p.click('button:has-text("Set up two-factor")'); await p.locator('svg[aria-label^="QR code"]').waitFor();
await shot(p, "qr"); { const raw = await p.locator('svg[aria-label^="QR code"]').screenshot(); const png = PNG.sync.read(raw); const uri = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data ?? ""; const secret = new URL(uri || "x:").searchParams.get("secret"); const stored = (await db.query("select totp_secret from users where email=$1", [owner])).rows[0].totp_secret; ok("QR on screen scans to this user's key", secret === stored && uri.startsWith("otpauth://totp/"), uri);
  const code = totp(secret); await p.fill("[name=code]", code); await p.click('button:has-text("Confirm & enable")'); ok("a code from the scanned key turns 2FA on", await seen(p, "Enabled.")); }

// ---- bulk approval, by a finance colleague ----
const mate = await newPage(); const fin = `fin${s}@x.test`; await signup(mate, "Fay Finance", fin, "Fin " + s);
await db.query("insert into memberships(company_id,user_id,role) select $1, id, 'finance' from users where email=$2", [cid, fin]); await db.query("update sessions set company_id=$1 where user_id=(select id from users where email=$2)", [cid, fin]);
const newPo = async (qty) => { await p.goto(base + "/app/purchasing/new"); await p.locator("[name=supplier]").selectOption({ index: 1 }); await p.locator("[name=item1]").selectOption({ label: "SAMPLE-SEAL — Sample seal" }); await p.fill("[name=qty1]", String(qty)); await p.fill("[name=price1]", "12.50"); await p.fill("[name=due1]", day(10)); await p.click('button:has-text("Save draft")'); await p.waitForURL(/purchasing\/[0-9a-f-]{36}/); await p.click('button:has-text("Submit for approval")'); await p.locator("text=You cannot approve an order you created").waitFor(); };
await newPo(10); await newPo(20); await newPo(30);
await p.goto(base + "/app/purchasing"); ok("nobody is offered approval of only their own orders", (await p.locator("input[name=po]").count()) === 0);
await mate.goto(base + "/app/purchasing"); await mate.getByLabel("Select all that I can approve").check(); await mate.locator("input[name=po]").first().uncheck(); await shot(mate, "bulk"); mate.once("dialog", (d) => d.accept()); await mate.click('button:has-text("Approve selected")');
ok("finance approves two of three at once", await seen(mate, "2 approved")); ok("the third still waits", (await db.query("select count(*)::int n from purchase_orders where company_id=$1 and status='pending_approval'", [cid])).rows[0].n === 1);

// ---- saved views ----
await p.goto(base + "/app/purchasing?q=PO&status=approved"); await p.click("summary:has-text('Save this view')"); { const f = form(p, "Save view"); await f.locator("[name=name]").fill("Approved POs"); await f.locator("button").click(); }
ok("view appears as a link", await p.locator('nav[aria-label="Saved views"] a:has-text("Approved POs")').waitFor({ timeout: 15000 }).then(() => true, () => false)); await shot(p, "views");
await p.goto(base + "/app/purchasing"); await p.click('nav[aria-label="Saved views"] a'); await p.waitForURL(/status=approved/); ok("view restores the filters", (await p.locator("#status").inputValue()) === "approved" && (await p.locator("#q").inputValue()) === "PO");
await mate.goto(base + "/app/purchasing"); ok("a colleague does not see it", (await mate.locator("text=Approved POs").count()) === 0);
p.once("dialog", (d) => d.accept()); await p.click('button:has-text("Delete view")'); ok("view can be deleted", await p.locator('nav[aria-label="Saved views"]').waitFor({ state: "detached", timeout: 15000 }).then(() => true, () => false));

// ---- form drafts ----
await p.goto(base + "/app/sales/new"); await p.waitForTimeout(500); await p.locator("[name=customer]").selectOption({ index: 1 }); await p.fill("[name=qty1]", "42"); ok("draft is saved while typing", await seen(p, "Draft saved"));
await p.goto(base + "/app"); await p.goto(base + "/app/sales/new"); ok("draft is offered on return", await seen(p, "unfinished draft")); await shot(p, "draft"); await p.click('button:has-text("Restore it")'); ok("restore fills the form", (await p.inputValue("[name=qty1]")) === "42" && (await p.inputValue("[name=customer]")) !== "");
await p.locator("[name=item1]").selectOption({ index: 1 }); await p.click('button:has-text("Save draft order")'); ok("a rejected form keeps the entries", await p.locator("[role=alert]").first().waitFor({ timeout: 15000 }).then(() => true, () => false) && (await p.inputValue("[name=qty1]")) === "42");
await p.fill("[name=due1]", day(20)); await p.click('button:has-text("Save draft order")'); await p.waitForURL(/sales\/[0-9a-f-]{36}/); await p.goto(base + "/app/sales/new"); await p.waitForTimeout(700); ok("saving the order clears its draft", (await p.locator("text=unfinished draft").count()) === 0 && (await db.query("select count(*)::int n from form_drafts where company_id=$1", [cid])).rows[0].n === 0);

// ---- refund of a sandbox payment ----
await p.goto(base + "/app/settings/billing"); await p.locator('form:has(button:has-text("Continue to payment"))').first().waitFor(); { const f = form(p, "Continue to payment"); for (const el of await f.locator("select").all()) await el.selectOption({ index: 1 }); await f.locator('button[type=submit]').click(); await p.waitForURL(/billing\/pay\//); await p.locator('button:has-text("payment")').first().click(); await p.waitForURL(/settings\/billing(\?|$)/); }
const boss = await newPage(); const staff = `bill${s}@x.test`; await signup(boss, "Bea Billing", staff, "Bea " + s); await db.query("update users set platform_role='billing' where email=$1", [staff]); await boss.goto(base + "/admin/billing");
{ const row = boss.locator(`tr:has-text("${company}")`).first(); await row.locator("summary").click(); await row.locator("[name=how]").selectOption("send"); await row.locator("[name=amount]").fill("100"); await row.locator("[name=reason]").fill("Goodwill"); boss.once("dialog", (d) => d.accept()); await row.locator("button").click(); ok("sandbox refund is sent and shown", await seen(boss, "₹100.00 refunded")); await shot(boss, "refunds"); }
await p.goto(base + "/app/settings/billing"); ok("the company sees its refund", await seen(p, "₹100.00 refunded"));

ok("no page errors", errs.length === 0, errs.join(" | ")); await b.close(); await db.end(); console.log(failed ? `${failed} FAILED` : "all passed"); process.exit(failed ? 1 : 0);
