// DEMO ONLY: creates a demo workspace with sample data and one login per role. Never run against production data.
// Usage: MIGRATE_DATABASE_URL=… DEMO_PASSWORD=… node scripts/seed-demo.mjs   (idempotent: skips if the demo company exists)
import pg from "pg"; import crypto from "node:crypto";
const url = process.env.MIGRATE_DATABASE_URL, pw = process.env.DEMO_PASSWORD;
if (!url || !pw || pw.length < 10) { console.error("Set MIGRATE_DATABASE_URL and DEMO_PASSWORD (10+ chars)"); process.exit(1); }
const hash = () => { const salt = crypto.randomBytes(16); return `scrypt$${salt.toString("base64")}$${crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString("base64")}`; };
const c = new pg.Client({ connectionString: url }); await c.connect();
const q = async (s, p = []) => (await c.query(s, p)).rows;
if ((await q("select 1 from companies where slug='demo-works'")).length) { console.log("demo already seeded"); await c.end(); process.exit(0); }
await c.query("begin");
const co = (await q("insert into companies(name,slug,billing_email,status,demo) values ('Demo Works (sample data)','demo-works','demo@forgeline.demo','active',true) returning id"))[0].id;
const gv = (await q("select v.id from plan_versions v join plans p on p.id=v.plan_id where p.code='growth' order by v.version desc limit 1"))[0].id;
await q("insert into subscriptions(company_id,plan_version_id,cycle,status,period_start,period_end) values ($1,$2,'monthly','active',now(),now()+interval '365 days')", [co, gv]);
const plant = (await q("insert into plants(company_id,code,name) values ($1,'DEMO-P1','Demo Plant') returning id", [co]))[0].id;
const loc = async (code, kind) => (await q("insert into locations(company_id,plant_id,code,name,kind) values ($1,$2,$3,$3,$4) returning id", [co, plant, code, kind]))[0].id;
const stock = await loc("DEMO-STORES", "stock"); await loc("DEMO-QUARANTINE", "quarantine"); await loc("DEMO-DISPATCH", "dispatch");
for (const [k, n] of [["EA", "Each"], ["KG", "Kilogram"], ["M", "Metre"]]) await q("insert into uoms(company_id,code,name) values ($1,$2,$3)", [co, k, n]);
for (let d = 1; d <= 5; d++) await q("insert into shift_calendar(company_id,plant_id,weekday) values ($1,$2,$3)", [co, plant, d]);
const wc = async (code, rate) => (await q("insert into work_centres(company_id,plant_id,code,name,cost_rate_per_hour_paise,overhead_pct) values ($1,$2,$3,$3,$4,40) returning id", [co, plant, code, rate]))[0].id;
const cnc = await wc("CNC", 60000), asm = await wc("ASSY", 30000);
await q("insert into machines(company_id,work_centre_id,code,name,pm_interval_days) values ($1,$2,'CNC-1','CNC lathe 1',90)", [co, cnc]);
const item = async (code, name, kind, tracking, lot, lt, std) => (await q("insert into items(company_id,code,name,kind,uom,tracking,lot_size,lead_time_days,std_cost_paise) values ($1,$2,$3,$4,'EA',$5,$6,$7,$8) returning id", [co, code, name, kind, tracking, lot, lt, std]))[0].id;
const pump = await item("PUMP-100", "Centrifugal pump 100", "make", "batch", 1, 3, 450000), body = await item("BODY-100", "Pump body casting, machined", "make", "none", 1, 2, 150000),
  shaft = await item("SHAFT-100", "Pump shaft", "buy", "batch", 10, 7, 40000), seal = await item("SEAL-20", "Mechanical seal", "buy", "none", 50, 5, 5000), bolt = await item("BOLT-M8", "Bolt M8", "buy", "none", 100, 4, 800);
for (const i of [pump, body, shaft, seal, bolt]) await q("insert into item_revisions(company_id,item_id,rev) values ($1,$2,'A')", [co, i]);
const bom = async (parent, lines) => { const b = (await q("insert into boms(company_id,item_id,version) values ($1,$2,1) returning id", [co, parent]))[0].id; for (const [comp, n, sc] of lines) await q("insert into bom_lines(company_id,bom_id,component_item_id,qty_per,scrap_pct) values ($1,$2,$3,$4,$5)", [co, b, comp, n, sc]); await q("update boms set status='released' where id=$1", [b]); };
await bom(pump, [[body, 1, 0], [shaft, 1, 0], [seal, 2, 0], [bolt, 8, 2]]); await bom(body, [[shaft, 0.5, 0]]);
for (const [it, w, setup, run] of [[pump, asm, 20, 25], [body, cnc, 30, 18]]) { const r = (await q("insert into routings(company_id,item_id,version,status) values ($1,$2,1,'released') returning id", [co, it]))[0].id; await q("insert into routing_ops(company_id,routing_id,seq,name,work_centre_id,setup_min,run_min_per_unit) values ($1,$2,10,'Main operation',$3,$4,$5)", [co, r, w, setup, run]); }
const cust = (await q("insert into customers(company_id,code,name,email) values ($1,'ACME','Acme Industries Pvt Ltd','buyer@acme.example') returning id", [co]))[0].id;
await q("insert into suppliers(company_id,code,name,email) values ($1,'STEEL','Steelworks Supplies','sales@steel.example')", [co]);
const sup = (await q("select id from suppliers where company_id=$1", [co]))[0].id;
// opening stock (adjustments) — shaft in an available batch so jobs can run
const shaftBatch = (await q("insert into batches(company_id,item_id,code,status,source_ref) values ($1,$2,'SH-OPEN-1','available','opening') returning id", [co, shaft]))[0].id;
for (const [it, n, cost, b] of [[bolt, 800, 800, null], [seal, 200, 5000, null], [shaft, 40, 40000, shaftBatch]]) await q("insert into stock_movements(company_id,item_id,batch_id,location_id,qty,kind,note,unit_cost_paise) values ($1,$2,$3,$4,$5,'adjust','Demo opening stock',$6)", [co, it, b, stock, n, cost]);
// a confirmed order so MRP has demand
const num = async (k, p) => (await q("select next_number($1,$2,$3) n", [co, k, p]))[0].n;
const so = (await q("insert into sales_orders(company_id,number,customer_id,status) values ($1,$2,$3,'confirmed') returning id", [co, await num("so", "SO"), cust]))[0].id;
await q("insert into sales_order_lines(company_id,order_id,line_no,item_id,qty,due_date,promised_date) values ($1,$2,1,$3,10,current_date+21,current_date+24)", [co, so, pump]);
// one login per role (same demo password)
const users = [["owner", "Olivia Owner", "owner", null], ["planner", "Pranav Planner", "planner", null], ["store", "Sana Stores", "storekeeper", null], ["operator", "Omar Operator", "operator", null], ["quality", "Quinn Quality", "quality", null], ["finance", "Farah Finance", "finance", null], ["customer", "Acme Buyer", "customer", cust]];
for (const [k, name, role, party] of users) {
  const u = (await q("insert into users(email,name,password_hash,email_verified_at) values ($1,$2,$3,now()) returning id", [`${k}@forgeline.demo`, name, hash()]))[0].id;
  await q("insert into memberships(company_id,user_id,role,party_id) values ($1,$2,$3,$4)", [co, u, role, party]);
}
await c.query("commit"); await c.end(); console.log("demo seeded: logins", users.map((u) => u[0] + "@forgeline.demo").join(", "));
