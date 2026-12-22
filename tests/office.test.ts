import { beforeAll, describe, expect, it } from "vitest";
import { type World, seedCompany, inCo } from "./helpers";
import { tx, type Db } from "@/lib/server/db";
import { createPO, submitPO, decidePO } from "@/lib/server/svc/procurement";
import { approvePOs, bulkMessage, pendingPOs } from "@/lib/server/svc/approvals";
import * as v from "@/lib/server/svc/views";
import { viewQuery } from "@/lib/domain/views";
import { applyDraft, readDraft, validDraft, type DraftData } from "@/lib/domain/drafts";
import { dropDraft, loadDraft, storeDraft } from "@/lib/server/svc/drafts";

let W: World; const as2 = <T>(fn: (c: Db) => Promise<T>) => tx(fn, { companyId: W.companyId, userId: W.user2 });
const from = (o: Record<string, string>) => (k: string) => o[k];
beforeAll(async () => { W = await seedCompany("office"); });

describe("saved views", () => {
  it("keeps only known filters in one canonical form", () => {
    expect(viewQuery("/app/sales", from({ status: "draft", q: " acme & co ", page: "4", evil: "x" }))).toBe("q=acme+%26+co&status=draft"); expect(viewQuery("/admin", from({ q: "x" }))).toBe("");
  });
  it("belongs to one person, replaces by name, and deletes", async () => {
    const o = W.ctx("owner"); await inCo(W, (c) => v.saveView(c, o, "/app/sales", "Late", from({ q: "a" }))); await inCo(W, (c) => v.saveView(c, o, "/app/sales", "late", from({ status: "draft" })));
    const mine = await inCo(W, (c) => v.listViews(c, "/app/sales")); expect(mine.map((x) => [x.name, x.query])).toEqual([["late", "status=draft"]]);
    expect(await as2((c) => v.listViews(c, "/app/sales"))).toEqual([]); await expect(as2((c) => v.deleteView(c, mine[0]!.id))).rejects.toThrow(/already deleted/);   // a colleague can neither see nor delete it
    const other = await seedCompany("office-b"); expect(await tx((c) => v.listViews(c, "/app/sales"), { companyId: other.companyId, userId: W.userId })).toEqual([]);
    await inCo(W, (c) => v.deleteView(c, mine[0]!.id)); expect(await inCo(W, (c) => v.listViews(c, "/app/sales"))).toEqual([]);
  });
  it("rejects empty filters, bad names, unknown lists and a 21st view", async () => {
    const o = W.ctx("owner"), save = (n: string, f: Record<string, string>, p = "/app/items") => inCo(W, (c) => v.saveView(c, o, p, n, from(f)));
    await expect(save("x", {})).rejects.toThrow(/filter first/); await expect(save(" ", { q: "a" })).rejects.toThrow(/name/); await expect(save("x", { q: "a" }, "/admin")).rejects.toThrow(/does not support/);
    for (let i = 0; i < 20; i++) await save("v" + i, { q: "a" + i }); await expect(save("one more", { q: "z" })).rejects.toThrow(/20 views/); await save("V3", { q: "changed" });
  });
});
describe("bulk purchase order approval", () => {
  const mk = async (by: "owner" | "manager" = "owner", submit = true) => { const x = W.ctx(by); return inCo(W, async (c) => { const p = await createPO(c, x, W.supplierId, [{ itemId: W.items.BOLT!, qty: 10, price: 250, dueDate: "2027-01-10" }]); if (submit) await submitPO(c, x, p.id); return p; }); };
  const ver = (id: string) => inCo(W, async (c) => (await c.query("select version from purchase_orders where id=$1", [id])).rows[0].version as number);
  const status = (id: string) => inCo(W, async (c) => (await c.query("select status, approved_by from purchase_orders where id=$1", [id])).rows[0]);
  const pick = async (...ids: string[]) => Promise.all(ids.map(async (id) => ({ id, version: await ver(id) })));
  it("approves what it can and explains each one it could not", async () => {
    const [a, b, own, draft, moved] = [await mk(), await mk(), await mk("manager"), await mk("owner", false), await mk()]; const picks = await pick(a.id, b.id, own.id, draft.id, moved.id);
    await inCo(W, async (c) => { await decidePO(c, W.ctx("manager"), moved.id, false, "Wrong price"); await submitPO(c, W.ctx("owner"), moved.id); });   // returned and resubmitted after the list was opened
    expect((await as2(pendingPOs)).find((r) => r.id === a.id)).toMatchObject({ number: a.number, supplier: "Steel Co", lines: 1, total: 2500 });
    const r = await as2((c) => approvePOs(c, W.ctx("manager"), [...picks, picks[0]!])); expect(r.approved).toEqual([a.number, b.number].sort());
    expect(Object.fromEntries(r.skipped.map((s) => [s.number, s.why]))).toEqual({ [own.number]: "you created it", [draft.number]: "This order is no longer awaiting approval.", [moved.number]: "changed since you opened the list" });
    expect(await status(a.id)).toEqual({ status: "approved", approved_by: W.user2 }); for (const p of [own, moved]) expect((await status(p.id)).status).toBe("pending_approval"); expect(bulkMessage(r)).toMatch(/^2 approved \(.+\)\. 3 not approved: /);
    expect((await inCo(W, (c) => c.query("select count(*)::int n from audit_log where action='po.approve' and entity_id = any($1)", [[a.id, b.id]]))).rows[0].n).toBe(2);
  });
  it("cannot reach another company's order, and two approvers cannot both approve", async () => {
    const o = await seedCompany("office-c"); const p = await mk(); const [k] = await pick(p.id);
    expect((await tx((c) => approvePOs(c, o.ctx("manager"), [k!]), { companyId: o.companyId, userId: o.user2 })).skipped).toEqual([{ number: "Unknown order", why: "not found" }]);
    const rs = await Promise.all([1, 2].map(() => as2((c) => approvePOs(c, W.ctx("manager"), [k!])))); expect(rs.map((r) => r.approved.length).sort()).toEqual([0, 1]);
    await expect(as2((c) => approvePOs(c, W.ctx("manager"), []))).rejects.toThrow(/at least one/);
  });
});

describe("form drafts", () => {
  const el = (name: string, value = "", type = "text", o: { checked?: boolean; options?: string[] } = {}) => { let v = value; return { name, type, checked: o.checked, get value() { return v; }, set value(x: string) { v = !o.options || o.options.includes(x) ? x : ""; } }; };
  it("keeps what was typed, never passwords, files, ids or one-time keys", () => {
    const f = [el("customer", "c1", "select-one"), el("qty1", "5"), el("qty1", "7"), el("a", "x", "checkbox", { checked: true }), el("a", "y", "checkbox"), el("pw", "secret", "password"), el("doc", "C:/x", "file"), el("key", "uuid", "hidden"), el("_draft", "item"), el("", "z")];
    expect(readDraft(f)).toEqual({ customer: ["c1"], qty1: ["5", "7"], a: ["x"] });
  });
  it("restores by name and position, and counts choices that no longer exist", () => {
    const f = [el("customer", "", "select-one", { options: ["c2"] }), el("qty1"), el("qty1"), el("a", "x", "checkbox"), el("a", "y", "checkbox", { checked: true }), el("other", "kept"), el("key", "fresh", "hidden")];
    expect(applyDraft(f, { customer: ["c1"], qty1: ["5", "7"], a: ["x"], key: ["old"] })).toBe(1); expect(f.map((e) => (e.type === "checkbox" ? e.checked : e.value))).toEqual(["", "5", "7", true, false, "kept", "fresh"]);
  });
  it("accepts only known forms and small plain values", () => {
    expect(validDraft("item", { a: ["1"] })).toBe(true); for (const [k, d] of [["salary", { a: ["1"] }], ["item", null], ["item", []], ["item", { a: "1" }], ["item", { a: [1] }], ["item", { _draft: ["x"] }], ["item", { a: ["x".repeat(20_001)] }]] as [string, unknown][]) expect(validDraft(k, d)).toBe(false);
  });
  it("is private to one person and company, replaced on save, dropped on success and after 30 days", async () => {
    const me = { companyId: W.companyId, userId: W.userId }, d = (x: string): DraftData => ({ name: [x] }); await inCo(W, (c) => storeDraft(c, me, "item", d("one"))); await inCo(W, (c) => storeDraft(c, me, "item", d("two"))); expect((await inCo(W, (c) => loadDraft(c, "item")))!.data).toEqual(d("two"));
    expect(await as2((c) => loadDraft(c, "item"))).toBeNull(); await as2((c) => dropDraft(c, "item")); await expect(as2((c) => storeDraft(c, me, "item", d("forged")))).rejects.toThrow(/row-level security/);
    const o = await seedCompany("office-d"); expect(await tx((c) => loadDraft(c, "item"), { companyId: o.companyId, userId: W.userId })).toBeNull(); expect((await inCo(W, (c) => loadDraft(c, "item")))!.data).toEqual(d("two"));
    await inCo(W, (c) => c.query("update form_drafts set updated_at=now()-interval '31 days'")); expect(await inCo(W, (c) => loadDraft(c, "item"))).toBeNull(); await inCo(W, (c) => storeDraft(c, me, "quotation", d("x"))); expect((await inCo(W, (c) => c.query("select form_key from form_drafts"))).rows).toEqual([{ form_key: "quotation" }]);
    await inCo(W, (c) => dropDraft(c, "quotation")); expect((await inCo(W, (c) => c.query("select 1 from form_drafts"))).rowCount).toBe(0);
  });
});
