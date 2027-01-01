import { chromium } from "playwright";
import pg from "pg";
export const BASE = process.env.E2E_BASE ?? "http://localhost:3100";
export const owner = () => new pg.Client({ connectionString: process.env.MIGRATE_DATABASE_URL });
/** Each suite signs in from its own address, so suites can run side by side without sharing the sign-in rate limit. */
export const FROM = { "x-forwarded-for": `10.${process.pid >> 8 & 255}.${process.pid & 255}.7` };
export async function launch() { const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] } : {}); return { browser, ctx: () => browser.newContext({ baseURL: BASE, extraHTTPHeaders: FROM }) }; }
let pass = 0, failN = 0; const failures = [];
export async function step(name, fn) { try { await fn(); pass++; console.log("  ✓", name); } catch (e) { failN++; failures.push(name); console.log("  ✗", name, "\n     ", String(e.message).split("\n")[0]); } }
export function done() { console.log(`\n${pass} passed, ${failN} failed`); if (failN) { console.log("FAILED:", failures.join("; ")); process.exit(1); } }
export async function emailLink(db, to, pattern) { for (let i = 0; i < 20; i++) { const r = await db.query("select body_text from email_outbox where to_email=$1 order by created_at desc limit 1", [to]); const m = r.rows[0]?.body_text.match(pattern); if (m) return m[0]; await new Promise((r) => setTimeout(r, 250)); } throw new Error("no email link for " + to); }
