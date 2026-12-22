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

//--next--
ok("no page errors", errs.length === 0, errs.join(" | ")); await b.close(); await db.end(); console.log(failed ? `${failed} FAILED` : "all passed"); process.exit(failed ? 1 : 0);
