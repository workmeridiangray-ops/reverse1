import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => import("./helpers/session"));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
import { cancelImport, commitImport, createApiKey, createWebhook, previewImport, retryDelivery, revokeApiKey } from "@/lib/data-actions";
import { hashKey } from "@/lib/data-core";
import { emitEvent, deliverWebhook } from "@/lib/webhooks-out";
import { submit } from "./helpers/session";
import { closeWorlds, makeWorld, type World } from "./helpers/world";

let w: World; beforeAll(async () => { w = await makeWorld(); }); afterAll(async () => { await closeWorlds(); });
const csv = (text: string, name = "data.csv") => new File([text], name, { type: "text/csv" });
const preview = (kind: string, file: File | null, who = w.owner) => submit(who, previewImport, { kind, file });
const jobOf = (r: { redirect: string | null; error: string }) => { const id = /job=([0-9a-f-]+)/.exec(r.redirect ?? "")?.[1]; if (!id) throw new Error(r.error || "no job"); return id; };
const job = (id: string) => w.one<{ status: string; ok_rows: number; error_rows: number; rows: Array<{ n: number; error: string | null }> }>("select status, ok_rows, error_rows, rows from import_jobs where id=$1", [id]);
const count = async (table: string, where: string, p: unknown[] = []) => (await w.one<{ n: number }>(`select count(*)::int n from ${table} where ${where}`, p)).n;
const HEAD = "student_no,full_name,email,dob,programme_code,batch_name\n";

describe("CSV import", () => {
  it("the preview explains each bad row by line number and writes no students", async () => {
    const id = jobOf(await preview("students", csv(HEAD + "P1,Asha,a@x.in,2007-01-31,BTECH,B2026\nP1,Again,,,BTECH,B2026\nP2,,,,BTECH,B2026\nP3,Bad Mail,nope,,BTECH,B2026\nP4,Bad Date,,31/01/2007,BTECH,B2026\nP5,Impossible Date,,2007-02-30,BTECH,B2026\nP6,Bad Batch,,,BTECH,B1999\n")));
    const j = await job(id); expect(j).toMatchObject({ status: "previewed", ok_rows: 1, error_rows: 6 }); expect(j.rows.map((r) => r.error?.slice(0, 18) ?? null)).toEqual([null, "Duplicate student_", "full_name is requi", "Invalid email.", "dob must be YYYY-M", "dob must be YYYY-M", "Unknown programme_"]); expect(j.rows[1]!.n).toBe(3);
    expect(await count("students", "student_no like 'P%'")).toBe(0); await submit(w.owner, cancelImport, { id });
  });
  it("commit inserts only the good rows, with their enrolment, and works once even on a double click", async () => {
    const id = jobOf(await preview("students", csv(HEAD + 'Q1,"Rao, Bina",,,BTECH,B2026\nQ2,,,,BTECH,B2026\nQ3,Chetan,,,BTECH,B2026\n'))); const r = await Promise.all([submit(w.owner, commitImport, { id, signed_off: "on" }), submit(w.owner, commitImport, { id, signed_off: "on" })]);
    expect(r.filter((x) => x.ok)).toHaveLength(1); expect(r.find((x) => !x.ok)!.error).toMatch(/already committed/); expect(await count("students", "student_no like 'Q%'")).toBe(2); expect(await count("students", "full_name='Rao, Bina'")).toBe(1);
    expect(await count("enrolments", "student_id in (select id from students where student_no like 'Q%')")).toBe(2); expect(await job(id)).toMatchObject({ status: "committed", ok_rows: 2, error_rows: 1 });
  });
  it("rows that became invalid between preview and commit are skipped, not duplicated", async () => {
    const id = jobOf(await preview("students", csv(HEAD + "T1,One,,,BTECH,B2026\nT2,Two,,,BTECH,B2026\n"))); await w.insert("students", { student_no: "t1", full_name: "Added meanwhile" }); await submit(w.owner, commitImport, { id, signed_off: "on" }); expect(await count("students", "upper(student_no)='T1'")).toBe(1); expect(await job(id)).toMatchObject({ ok_rows: 1, error_rows: 1 });
  });
  it("a cancelled import cannot be committed", async () => { const id = jobOf(await preview("students", csv(HEAD + "X1,One,,,BTECH,B2026\n"))); await submit(w.owner, cancelImport, { id }); expect((await submit(w.owner, commitImport, { id, signed_off: "on" })).error).toMatch(/already cancelled/); });
  it("the plan's student limit applies to imports as a whole", async () => {
    const id = jobOf(await preview("students", csv(HEAD + "L1,One,,,BTECH,B2026\nL2,Two,,,BTECH,B2026\n"))); const active = await count("students", "status in ('active','deferred')");
    const old = await w.one<{ id: string; v: string }>("select id, plan_version_id v from subscriptions where tenant_id=$1", [w.tenantId]);
    const { asSystem } = await import("@/lib/db"); const tight = (await asSystem((tx) => tx.one<{ id: string }>("insert into plan_versions(plan_id, version, effective_from, price_month_minor, price_year_minor, max_students, max_users, max_campuses, max_storage_mb, features) select plan_id, (select max(version)+1 from plan_versions x where x.plan_id=v.plan_id), current_date + 3650, price_month_minor, price_year_minor, $2, max_users, max_campuses, max_storage_mb, features from plan_versions v where id=$1 returning id", [old.v, active + 1]))).id;
    await w.exec("update subscriptions set plan_version_id=$2 where id=$1", [old.id, tight]); expect((await submit(w.owner, commitImport, { id, signed_off: "on" })).error).toMatch(/Your plan allows/); expect(await count("students", "student_no like 'L%'")).toBe(0);
    await w.exec("update subscriptions set plan_version_id=$2 where id=$1", [old.id, old.v]); await asSystem((tx) => tx.exec("delete from plan_versions where id=$1", [tight]));
  });
  it("opening balances post to the ledger to the paisa", async () => {
    const st = await w.student(); const id = jobOf(await preview("opening_balances", csv(`student_no,amount_rupees,note\n${st.no},1234.56,2025 dues\n${st.no},-5,\n${st.no},1.234,\nNOPE,10,\n`))); expect(await job(id)).toMatchObject({ ok_rows: 1, error_rows: 3 }); await submit(w.owner, commitImport, { id, signed_off: "on" });
    expect(await w.one("select amount_minor, kind, note from fee_ledger where student_id=$1", [st.id])).toEqual({ amount_minor: 123456, kind: "demand", note: "Opening balance: 2025 dues" });
  });
  it("courses check credits, kind and department", async () => { const id = jobOf(await preview("courses", csv("code,title,department_code,credits,kind\nK1,Ok,CSE,4,\nK2,Half,CSE,1.5,\nK3,Kind,CSE,3,sport\nK4,Dept,NOPE,3,\n"))); expect(await job(id)).toMatchObject({ ok_rows: 1, error_rows: 3 }); });
  it("wrong files are explained", async () => { expect((await preview("students", null)).error).toMatch(/Choose a CSV/); expect((await preview("students", csv("x", "a.xlsx"))).error).toMatch(/\.csv/); expect((await preview("students", csv(HEAD))).error).toMatch(/no data rows/); expect((await preview("students", csv("student_no\n1\n"))).error).toMatch(/Missing column\(s\): full_name/); });
  it("needs the import permission and cannot see another institution's job", async () => { expect((await preview("students", csv(HEAD), await w.staff("faculty"))).error).toMatch(/permission/); const id = jobOf(await preview("students", csv(HEAD + "Z1,One,,,BTECH,B2026\n"))); expect((await submit((await makeWorld()).owner, commitImport, { id, signed_off: "on" })).error).toMatch(/not found/); });
});

describe("API keys", () => {
  it("are shown once, stored only as a hash, need a scope, and can be revoked", async () => {
    expect((await submit(w.owner, createApiKey, { name: "x" })).fields.name).toBeTruthy(); const raw = /crk_[\w-]+/.exec((await submit(w.owner, createApiKey, { name: "MIS", "scope_students:read": "on" })).message)![0];
    const k = await w.one<{ id: string; key_hash: string; scopes: string[] }>("select id, key_hash, scopes from api_keys where tenant_id=$1", [w.tenantId]); expect(k.key_hash).toBe(hashKey(raw)); expect(k.scopes).toEqual(["students:read"]); expect(JSON.stringify(await w.db((tx) => tx.q("select * from audit_log where action='apikey.created'")))).not.toContain(raw);
    await submit(w.owner, revokeApiKey, { id: k.id }); expect(await count("api_keys", "id=$1 and revoked_at is not null", [k.id])).toBe(1);
  });
});

describe("outgoing webhooks", () => {
  let server: Server, url = "", status = 200, headers: Record<string, string> = {}; const seen: Array<{ req: IncomingMessage; body: string }> = [];
  beforeAll(async () => { server = createServer((req, res) => { let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => { seen.push({ req, body }); res.writeHead(status, headers); res.end(); }); }); await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`; });
  afterAll(() => new Promise<void>((r) => { server.close(() => r()); }));
  const last = () => w.one<{ id: string; status: string; response_code: number | null }>("select id, status, response_code from webhook_deliveries where tenant_id=$1 order by created_at desc limit 1", [w.tenantId]); let secret = "";
  it("are signed so the receiver can verify them, and go only to endpoints that chose the event", async () => {
    secret = /whsec_[\w-]+/.exec((await submit(w.owner, createWebhook, { url, "ev_results.published": "on" })).message)![0]; await w.db((tx) => emitEvent(tx, w.tenantId, "student.enrolled", { id: 1 })); expect(await count("webhook_deliveries", "true")).toBe(0);
    await w.db((tx) => emitEvent(tx, w.tenantId, "results.published", { id: 2 })); const d = await last(); await deliverWebhook(w.tenantId, d.id); expect(await last()).toMatchObject({ status: "delivered", response_code: 200 });
    const m = seen.at(-1)!; expect(m.req.headers["x-campusrun-signature"]).toBe(createHmac("sha256", secret).update(m.body).digest("hex")); const n = seen.length; await deliverWebhook(w.tenantId, d.id); expect(seen).toHaveLength(n);
  });
  it("a failure is recorded and can be retried; a delivered one cannot", async () => {
    const done = await last(); expect((await submit(w.owner, retryDelivery, { id: done.id })).error).toMatch(/Only failed/); status = 500; await w.db((tx) => emitEvent(tx, w.tenantId, "results.published", { id: 3 })); const d = await last(); await expect(deliverWebhook(w.tenantId, d.id)).rejects.toThrow("HTTP 500"); expect((await last()).status).toBe("failed");
    status = 200; expect((await submit(w.owner, retryDelivery, { id: d.id })).ok).toBe(true); await deliverWebhook(w.tenantId, d.id); expect((await last()).status).toBe("delivered");
  });
  it("redirects are not followed, so an endpoint cannot bounce us to an internal address", async () => { status = 302; headers = { location: url.replace("/hook", "/internal") }; await w.db((tx) => emitEvent(tx, w.tenantId, "results.published", { id: 4 })); await expect(deliverWebhook(w.tenantId, (await last()).id)).rejects.toThrow(); expect(seen.some((x) => x.req.url === "/internal")).toBe(false); });
  it("the address is checked again at delivery time, not only when it was saved", async () => { status = 200; headers = {}; await w.db((tx) => emitEvent(tx, w.tenantId, "results.published", { id: 5 })); const n = seen.length; process.env.WEBHOOK_BLOCK_PRIVATE = "1"; try { await expect(deliverWebhook(w.tenantId, (await last()).id)).rejects.toThrow(/not reachable/); } finally { delete process.env.WEBHOOK_BLOCK_PRIVATE; } expect(seen).toHaveLength(n); });
});
