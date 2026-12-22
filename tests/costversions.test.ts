import { beforeAll, describe, expect, it } from "vitest";
import { type World, seedCompany, inCo } from "./helpers";
import * as cv from "@/lib/server/svc/costversions";
import * as prod from "@/lib/server/svc/production";
import * as inv from "@/lib/server/svc/inventory";
import { jobCostFor, closePeriod } from "@/lib/server/svc/costing";
import { rollUpStandards } from "@/lib/domain/stdcost";
import { addDays, iso } from "@/lib/domain/dates";

let W: World; const due = addDays(iso(new Date()), 10);
beforeAll(async () => { W = await seedCompany("costver"); });
const line = (id: string, item: string) => inCo(W, async (c) => { const r = (await c.query("select material_paise m, labour_paise l, overhead_paise o, total_paise t, source from cost_version_lines where version_id=$1 and item_id=$2", [id, W.items[item]])).rows[0]; return [r.m, r.l, r.o, r.t, r.source].map((v) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v)); });
const std = (item: string) => inCo(W, async (c) => Number((await c.query("select std_cost_paise s from items where id=$1", [W.items[item]])).rows[0].s));

describe("standard-cost roll-up", () => {
  it("applies yield, scrap and setup per lot", () => {
    const r = rollUpStandards([{ id: "A", lotSize: 10, currentPaise: 0 }, { id: "B", lotSize: 1, currentPaise: 1000 }], (i) => (i === "A" ? { item: "A", yieldPct: 80, lines: [{ component: "B", qtyPer: 2, scrapPct: 10 }] } : undefined), (i) => (i === "A" ? [{ setupMin: 60, runMinPerUnit: 6, rateHourPaise: 60000, overheadPct: 25 }] : undefined));
    expect(r.get("A")).toEqual({ material: 2750, labour: 12000, overhead: 3000, total: 17750, source: "rolled_up" });
  });
  it("refuses a BOM loop instead of hanging", () => { const b = (i: string) => ({ item: i, yieldPct: 100, lines: [{ component: i === "A" ? "B" : "A", qtyPer: 1, scrapPct: 0 }] }); expect(() => rollUpStandards([{ id: "A", lotSize: 1, currentPaise: 0 }, { id: "B", lotSize: 1, currentPaise: 0 }], b, () => undefined)).toThrow(/cycle/); });
});
describe("cost versions", () => {
  let v1: string, oldJob: string;
  it("drafts from BOMs and routings without touching the live standard; manual costs carry into parents", async () => {
    oldJob = await inCo(W, async (c) => { const w = await prod.createWO(c, W.ctx(), { itemId: W.items.HOUSING!, qty: 5, dueDate: due, plantId: W.plantId }); await prod.releaseWO(c, W.ctx(), w.id); await c.query("update work_orders set completed_qty=5 where id=$1", [w.id]); return w.id; });
    await expect(inCo(W, (c) => cv.createVersion(c, W.ctx("viewer", W.user2), "x", "standard"))).rejects.toThrow(/not allowed/);
    v1 = (await inCo(W, (c) => cv.createVersion(c, W.ctx(), "FY27", "standard"))).id;
    expect(await line(v1, "HOUSING")).toEqual([6000, 21000, 10500, 37500, "rolled_up"]);      // worked example in docs/costing.md
    expect(await line(v1, "PUMP")).toEqual([37900, 21000, 10500, 69400, "rolled_up"]); expect(await std("HOUSING")).toBe(8000);
    await inCo(W, (c) => cv.setManual(c, W.ctx(), v1, W.items.CASTING!, 4000)); expect((await line(v1, "HOUSING"))[3]).toBe(39500); expect((await line(v1, "PUMP"))[3]).toBe(71400);
    await inCo(W, (c) => cv.recalcVersion(c, W.ctx(), v1)); expect(await line(v1, "CASTING")).toEqual([4000, 0, 0, 4000, "manual"]);
    await inCo(W, (c) => cv.setManual(c, W.ctx(), v1, W.items.CASTING!, null)); expect(await line(v1, "CASTING")).toEqual([3000, 0, 0, 3000, "standard"]);
  });
  it("activation revalues made stock, supersedes the old version and leaves released jobs alone", async () => {
    await inCo(W, (c) => inv.post(c, W.ctx(), { itemId: W.items.HOUSING!, locationId: W.stockLoc, qty: 4, kind: "output", unitCostPaise: 8000 }));
    await expect(inCo(W, (c) => cv.activateVersion(c, W.ctx(), v1, " "))).rejects.toThrow(/reason/);
    const before = await inCo(W, (c) => jobCostFor(c, oldJob)); expect(before.standardTotal).toBe(40000);
    expect((await inCo(W, (c) => cv.activateVersion(c, W.ctx(), v1, "New year"))).revaluation).toBe(4 * (37500 - 8000));
    expect(await std("HOUSING")).toBe(37500); expect((await inCo(W, (c) => jobCostFor(c, oldJob))).standardTotal).toBe(40000);
    const n = await inCo(W, async (c) => { const w = await prod.createWO(c, W.ctx(), { itemId: W.items.HOUSING!, qty: 1, dueDate: due, plantId: W.plantId }); await prod.releaseWO(c, W.ctx(), w.id); return (await c.query("select std_unit_paise, cost_version_id from work_orders where id=$1", [w.id])).rows[0]; });
    expect(n).toEqual({ std_unit_paise: 37500, cost_version_id: v1 });
    await expect(inCo(W, (c) => cv.setManual(c, W.ctx(), v1, W.items.BOLT!, 1))).rejects.toThrow(/only a draft/);
    await expect(inCo(W, (c) => c.query("update cost_version_lines set material_paise=1 where version_id=$1", [v1]))).rejects.toThrow(/Only a draft/);
    await expect(inCo(W, (c) => cv.assertStdEditable(c, W.items.HOUSING!, 1))).rejects.toThrow(/cost version CV-/); await inCo(W, (c) => cv.assertStdEditable(c, W.items.HOUSING!, 37500));
  });
  it("uses receipt averages when asked, rejects stale drafts, zero costs and closed periods, and keeps one active version", async () => {
    await inCo(W, (c) => inv.post(c, W.ctx(), { itemId: W.items.BOLT!, locationId: W.stockLoc, qty: 10, kind: "receipt", unitCostPaise: 150 }));
    const v2 = (await inCo(W, (c) => cv.createVersion(c, W.ctx(), "Q2", "average"))).id; expect(await line(v2, "BOLT")).toEqual([150, 0, 0, 150, "average"]);
    await inCo(W, (c) => c.query("update items set std_cost_paise=101 where id=$1", [W.items.BOLT])); await expect(inCo(W, (c) => cv.activateVersion(c, W.ctx(), v2, "x"))).rejects.toThrow(/Recalculate/);
    await inCo(W, (c) => cv.setManual(c, W.ctx(), v2, W.items.BOLT!, 0)); await expect(inCo(W, (c) => cv.activateVersion(c, W.ctx(), v2, "x"))).rejects.toThrow(/zero cost: BOLT/); await inCo(W, (c) => cv.setManual(c, W.ctx(), v2, W.items.BOLT!, null));
    await inCo(W, (c) => cv.activateVersion(c, W.ctx(), v2, "Prices up"));
    expect(await inCo(W, async (c) => (await c.query("select status from cost_versions order by number")).rows.map((r) => r.status))).toEqual(["superseded", "active"]);
    const v3 = (await inCo(W, (c) => cv.createVersion(c, W.ctx(), "Q3", "standard"))).id; await inCo(W, (c) => c.query("update work_orders set status='cancelled'")); await inCo(W, (c) => closePeriod(c, W.ctx(), iso(new Date()).slice(0, 7)));
    await expect(inCo(W, (c) => cv.activateVersion(c, W.ctx(), v3, "late"))).rejects.toThrow(/closed/);
  });
  it("still costs an inactive component that a live BOM uses", async () => {
    const o = await seedCompany("costver-inactive"); await inCo(o, (c) => c.query("update items set active=false where id=$1", [o.items.CASTING]));
    const v = (await inCo(o, (c) => cv.createVersion(c, o.ctx(), "x", "standard"))).id;
    expect(await inCo(o, async (c) => (await c.query("select l.material_paise m from cost_version_lines l where version_id=$1 and item_id=$2", [v, o.items.HOUSING])).rows[0].m)).toBe(6000);
    expect(await inCo(o, async (c) => (await c.query("select 1 from cost_version_lines where version_id=$1 and item_id=$2", [v, o.items.CASTING])).rowCount)).toBe(0);
  });
  it("is private to the company", async () => { const o = await seedCompany("costver-other"); expect(await inCo(o, async (c) => (await c.query("select 1 from cost_versions union all select 1 from cost_version_lines")).rowCount)).toBe(0); });
});
