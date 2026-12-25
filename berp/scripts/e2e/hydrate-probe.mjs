// Stress check: many people opening data-heavy pages at once must never make React discard and redraw a page.
// Run: E2E_SCRIPT=scripts/e2e/hydrate-probe.mjs npm run test:e2e   (this failed on Next 15.5, whose bundled React resumed hydration at the wrong element)
import { createRequire } from "node:module";
import pg from "pg";
const { chromium } = createRequire(import.meta.url)("playwright"), BASE = process.env.E2E_BASE;
const b = await chromium.launch(), c = await b.newContext(), p = await c.newPage(); await p.goto(BASE + "/signup");
for (const [l, v] of [["Your name", "P"], ["Company name", "Probe Co"], ["Work email", "p@example.test"], ["Password", "first-password-123"]]) await p.getByLabel(l).fill(v);
await p.getByRole("button", { name: "Create workspace" }).click(); await p.waitForURL("**/app**");
const db = new pg.Client({ connectionString: process.env.PG_URL }); await db.connect();
await db.query("insert into customers (tenant_id,name) select t.id,'Customer '||g from tenants t, generate_series(1,45) g; insert into items (tenant_id,sku,name,sale_price_paise) select t.id,'SKU-'||g,'Item number '||g,100 from tenants t, generate_series(1,60) g"); await db.end();
const state = await c.storageState(), urls = ["/app/sales/new", "/app/reports?r=ap", "/app/customers", "/app/items", "/app/settings", "/app/reports?r=ar"], hits = [], end = Date.now() + 45000; let n = 0;
await Promise.all(Array.from({ length: 12 }, async (_, w) => { const g = await (await b.newContext({ storageState: state })).newPage(); g.on("pageerror", (e) => hits.push(`${g.url()} ${e.message.slice(0, 60)}`)); while (Date.now() < end) { n++; await g.goto(BASE + urls[(n + w) % urls.length], { waitUntil: "load" }).catch(() => {}); await g.waitForTimeout(120); } }));
await b.close(); console.log(`${n} loads, ${hits.length} page errors`, hits.slice(0, 3).join(" | ")); process.exit(hits.length ? 1 : 0);
