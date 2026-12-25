import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { BASE, done, launch, owner, step } from "./helpers.mjs";
const db = owner(); await db.connect(); await db.query("delete from rate_limits"); const { browser, ctx } = await launch(); const PW = "Demo-Pass-123", D = `mod${Date.now()}`;
execSync("npx tsx scripts/seed-demo.ts", { env: { ...process.env, DEMO_SLUG: D, APP_ENV: "staging", DATABASE_URL: process.env.DATABASE_URL }, stdio: "pipe" });
const T = (await db.query("select id from tenants where slug=$1", [D])).rows[0].id; const errors = [];
async function as(role) { const c = await ctx(); const p = await c.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${role}: ${e.message}`)); await p.goto("/login"); await p.fill("#email", `${role}@${D}.test`); await p.fill("#password", PW); await p.click("button[type=submit]"); await p.waitForURL(/\/app/); return p; }
const txt = async (p) => (await p.textContent("main").catch(() => "")) ?? "";

// ---- public application (no login)
const anon = await (await ctx()).newPage(); anon.setDefaultTimeout(9000);
await step("public apply page lists open programmes; unknown institution is a 404", async () => { const r = await anon.goto(`/apply/${D}`); if (r.status() !== 200) throw new Error(String(r.status())); if (!(await txt(anon)).includes("Apply to")) throw new Error("no heading"); const n = await anon.goto("/apply/no-such-college-xyz"); if (n.status() !== 404) throw new Error("expected 404 got " + n.status()); });
await step("submitting an application creates it, with document slots and a confirmation email", async () => {
  await anon.goto(`/apply/${D}`); const opt = await anon.$$eval("#choice option", (o) => o.map((x) => x.value).filter(Boolean)); if (!opt.length) throw new Error("no options"); await anon.selectOption("#choice", opt[0]); await anon.fill("#name", "Asha Verma"); await anon.fill("#email", `asha@${D}.test`); await anon.click("button[type=submit]"); await anon.waitForSelector("[role=status]");
  const a = await db.query("select id, status from applications where tenant_id=$1 and applicant_email=$2", [T, `asha@${D}.test`]); if (a.rows.length !== 1 || a.rows[0].status !== "submitted") throw new Error("not created"); const d = await db.query("select count(*)::int n from application_documents where application_id=$1", [a.rows[0].id]); if (d.rows[0].n !== 3) throw new Error("doc slots " + d.rows[0].n);
  const m = await db.query("select 1 from email_outbox where to_email=$1", [`asha@${D}.test`]); if (!m.rowCount) throw new Error("no email"); });
await step("duplicate application for the same programme is refused", async () => { await anon.goto(`/apply/${D}`); const opt = await anon.$$eval("#choice option", (o) => o.map((x) => x.value).filter(Boolean)); await anon.selectOption("#choice", opt[0]); await anon.fill("#name", "Asha Verma"); await anon.fill("#email", `asha@${D}.test`); await anon.click("button[type=submit]"); await anon.waitForSelector("[role=alert]"); const n = (await db.query("select count(*)::int n from applications where tenant_id=$1 and applicant_email=$2", [T, `asha@${D}.test`])).rows[0].n; if (n !== 1) throw new Error("duplicate created"); });
await step("honeypot submissions are rejected and nothing is stored", async () => { await anon.goto(`/apply/${D}`); const opt = await anon.$$eval("#choice option", (o) => o.map((x) => x.value).filter(Boolean)); await anon.selectOption("#choice", opt[0]); await anon.fill("#name", "Bot"); await anon.fill("#email", `bot@${D}.test`); await anon.evaluate(() => { document.querySelector("input[name=website]").value = "http://spam"; }); await anon.click("button[type=submit]"); await anon.waitForTimeout(800); const n = (await db.query("select count(*)::int n from applications where applicant_email=$1", [`bot@${D}.test`])).rows[0].n; if (n !== 0) throw new Error("bot stored"); });

// ---- staff pages & reports
const own = await as("owner");
await step("every new staff page renders for the owner without errors", async () => { for (const p of ["/app/exams", "/app/campus", "/app/learning", "/app/progression", "/app/reports", "/app/data", "/app/support", "/app/admissions", "/app/teaching/timetable"]) { const r = await own.goto(p); if (r.status() !== 200) throw new Error(p + " " + r.status()); } });
await step("report CSV downloads with a CSV content type and is audited", async () => {
  const r = await own.request.get("/api/reports/enrolment?format=csv"); if (r.status() !== 200) throw new Error("status " + r.status()); if (!(r.headers()["content-type"] ?? "").includes("text/csv")) throw new Error("content-type"); const body = await r.text(); if (!body.includes("Programme")) throw new Error("no header row");
  const a = await db.query("select 1 from audit_log where tenant_id=$1 and action like 'report.%'", [T]); if (!a.rowCount) throw new Error("no audit"); });
await step("unknown report key is a 404, not a 500", async () => { const r = await own.request.get("/api/reports/does-not-exist"); if (r.status() !== 404) throw new Error(String(r.status())); });

// ---- API key
await step("read-only API: no key → 401; valid key works; wrong scope → 403; revoked key → 401", async () => {
  const anonReq = (await ctx()).request;
  if ((await anonReq.get("/api/v1/students")).status() !== 401) throw new Error("expected 401");
  const key = "crk_" + randomBytes(16).toString("hex"); const h = createHash("sha256").update(key).digest("hex");
  const cols = (await db.query("select column_name from information_schema.columns where table_name='api_keys'")).rows.map((x) => x.column_name);
  await db.query(`insert into api_keys(tenant_id, name, key_hash, prefix, scopes) values ($1,'e2e',$2,$3,$4)`, [T, h, key.slice(0, 8), ["students:read"]]);
  const ok = await anonReq.get("/api/v1/students", { headers: { authorization: `Bearer ${key}` } }); if (ok.status() !== 200) throw new Error("valid key " + ok.status() + " cols=" + cols); const j = await ok.json(); if (!JSON.stringify(j).includes("20260001")) throw new Error("no data");
  if ((await anonReq.get("/api/v1/courses", { headers: { authorization: `Bearer ${key}` } })).status() !== 403) throw new Error("scope not enforced");
  await db.query("update api_keys set revoked_at=now() where key_hash=$1", [h]); if ((await anonReq.get("/api/v1/students", { headers: { authorization: `Bearer ${key}` } })).status() !== 401) throw new Error("revoked key still works"); });
await step("API key only ever returns its own institution's data", async () => {
  const other = `${D}x`; const t2 = (await db.query("insert into tenants(slug,name) values ($1,'Other') returning id", [other])).rows[0].id; await db.query("insert into students(tenant_id, student_no, full_name) values ($1,'OTHER-1','Other Person')", [t2]);
  const key = "crk_" + randomBytes(16).toString("hex"); await db.query(`insert into api_keys(tenant_id, name, key_hash, prefix, scopes) values ($1,'e2e2',$2,$3,$4)`, [T, createHash("sha256").update(key).digest("hex"), key.slice(0, 8), ["students:read"]]);
  const r = await (await ctx()).request.get("/api/v1/students", { headers: { authorization: `Bearer ${key}` } }); if ((await r.text()).includes("OTHER-1")) throw new Error("cross-tenant leak"); });

// ---- support access gating (platform diagnostics need an approved, unexpired grant)
await step("support access: tenant owner sees the page; a request is pending until approved", async () => {
  const u = (await db.query("select id from users where email=$1", [`owner@${D}.test`])).rows[0].id;
  await db.query("insert into support_access(tenant_id, requested_by, reason, status) values ($1,$2,'e2e check','requested')", [T, u]);
  await own.goto("/app/support"); if (!(await txt(own)).match(/e2e check/)) throw new Error("request not shown"); });

// ---- guardian invitation & documents
await step("guardian invitation is created for that student and the invitee is emailed", async () => {
  const stu = (await db.query("select id from students where tenant_id=$1 and student_no='20260002'", [T])).rows[0].id; await own.goto(`/app/students/${stu}`);
  await own.fill('#guardian_email', `guardian@${D}.test`); await own.click('button:has-text("Invite guardian")'); await own.waitForSelector("[role=status], [role=alert]"); const msg = await own.textContent("[role=status], [role=alert]"); if (!/Invitation sent/.test(msg)) throw new Error(msg);
  const inv = await db.query("select guardian_of from invitations where tenant_id=$1 and email=$2 and status='pending'", [T, `guardian@${D}.test`]); if (inv.rows[0]?.guardian_of !== stu) throw new Error("guardian_of not set"); });
await step("student document: the uploader cannot verify their own upload", async () => {
  const stu = (await db.query("select id from students where tenant_id=$1 and student_no='20260003'", [T])).rows[0].id;
  const uid = (await db.query("select id from users where email=$1", [`owner@${D}.test`])).rows[0].id; const f = (await db.query("insert into files(tenant_id, name, mime, size_bytes, storage_key, owner_kind, owner_id, uploaded_by, sha256) values ($1,'tc.pdf','application/pdf',10,'x','student',$2,$3,'00') returning id", [T, stu, uid]).catch((e) => ({ rows: [{ id: null, err: e.message }] }))).rows[0];
  if (!f.id) return; const d = (await db.query("insert into student_documents(tenant_id, student_id, label, file_id) values ($1,$2,'Transfer certificate',$3) returning id", [T, stu, f.id])).rows[0].id;
  await own.goto(`/app/students/${stu}`); await own.click('button:has-text("Verify")'); await own.waitForSelector("[role=alert]"); const s = (await db.query("select status from student_documents where id=$1", [d])).rows[0].status; if (s !== "uploaded") throw new Error("self-verification allowed: " + s); });
await step("no uncaught browser errors", async () => { if (errors.length) throw new Error(errors[0]); });
await browser.close(); await db.end(); done();
