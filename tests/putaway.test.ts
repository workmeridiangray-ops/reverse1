import { beforeAll, describe, expect, it } from "vitest";
import { type World, seedCompany, inCo } from "./helpers";
import * as put from "@/lib/server/svc/putaway";
import * as inv from "@/lib/server/svc/inventory";
import { planPutaway } from "@/lib/domain/putaway";

describe("putaway plan", () => {
  it("fills bins in order, skips full ones, and reports what does not fit", () => {
    const o = [{ locationId: "a", code: "A", room: 5 }, { locationId: "b", code: "B", room: -1 }, { locationId: "c", code: "C", room: 10 }];
    expect(planPutaway(12, o)).toEqual({ steps: [{ locationId: "a", code: "A", qty: 5 }, { locationId: "c", code: "C", qty: 7 }], left: 0 });
    expect(planPutaway(20, o).left).toBe(5); expect(planPutaway(3, []).left).toBe(3);
    expect(planPutaway(99, [{ locationId: "z", code: "Z", room: null }]).left).toBe(0);
  });
});
let W: World, recv: string, rack: string, b1: string, b2: string;
const held = (item: string, l: string) => inCo(W, async (c) => Number((await c.query("select coalesce(sum(qty),0) q from stock_balances where item_id=$1 and location_id=$2", [item, l])).rows[0].q));
const mkLoc = (code: string, parent: string | null = null, receiving = false, plant = W.plantId) => inCo(W, async (c) => (await c.query("insert into locations(company_id,plant_id,code,name,parent_id,is_receiving) values ($1,$2,$3,$3,$4,$5) returning id", [W.companyId, plant, code, parent, receiving])).rows[0].id as string);
beforeAll(async () => {
  W = await seedCompany("putaway"); recv = await mkLoc("RECV", null, true); rack = await mkLoc("RACK-1"); b1 = await mkLoc("R1-01", rack); b2 = await mkLoc("R1-02", rack);
  await inCo(W, (c) => inv.post(c, W.ctx(), { itemId: W.items.BOLT!, locationId: recv, qty: 100, kind: "receipt", unitCostPaise: 100 }));
});
const go = (o: Partial<Parameters<typeof put.putaway>[2]>) => inCo(W, (c) => put.putaway(c, W.ctx(), { itemId: W.items.BOLT!, batchId: null, from: recv, to: b1, qty: 10, reason: "", ...o }));
describe("putaway", () => {
  it("suggests bins from rules and moves stock without changing the total or its availability", async () => {
    await inCo(W, async (c) => { await put.saveRule(c, W.ctx(), { itemId: W.items.BOLT!, locationId: b1, priority: 1, maxQty: 60 }); await put.saveRule(c, W.ctx(), { itemId: W.items.BOLT!, locationId: b2, priority: 2, maxQty: null }); });
    const w = await inCo(W, (c) => put.worklist(c)); expect(w).toHaveLength(1);
    expect(w[0]!.plan.steps.map((s: { code: string; qty: number }) => [s.code, s.qty])).toEqual([["R1-01", 60], ["R1-02", 40]]);
    expect(await inCo(W, (c) => inv.onHand(c, W.items.BOLT!, { availableOnly: true }))).toBe(100);   // counted before putaway, so planning does not rebuy
    await go({ qty: 60, key: "k1" }); expect((await go({ qty: 60, key: "k1" })).duplicate).toBe(true);
    expect([await held(W.items.BOLT!, recv), await held(W.items.BOLT!, b1)]).toEqual([40, 60]);
    expect(await inCo(W, (c) => inv.onHand(c, W.items.BOLT!))).toBe(100);
  });
  it("needs a reason to overfill a bin, and refuses racks, receiving areas and non-receiving sources", async () => {
    await expect(go({ qty: 1 })).rejects.toThrow(/room for 0/); await go({ qty: 1, reason: "Aisle blocked" });
    await expect(go({ to: rack })).rejects.toThrow(/active stock bin/); await expect(go({ to: recv })).rejects.toThrow(/active stock bin/); await expect(go({ from: b1, to: b2 })).rejects.toThrow(/starts from a receiving/);
    await expect(go({ to: b2, qty: 500 })).rejects.toThrow(/insufficient stock/);
  });
  it("holds quarantined batches until they are released", async () => {
    const b = await inCo(W, async (c) => { const id = (await c.query("insert into batches(company_id,item_id,code,status) values ($1,$2,'Q1','quarantine') returning id", [W.companyId, W.items.CASTING])).rows[0].id; await inv.post(c, W.ctx(), { itemId: W.items.CASTING!, batchId: id, locationId: recv, qty: 5, kind: "receipt" }); return id as string; });
    expect((await inCo(W, (c) => put.worklist(c))).find((r) => r.batch_id === b)!.blocked).toBe(true);
    await expect(go({ itemId: W.items.CASTING!, batchId: b, qty: 5 })).rejects.toThrow(/quarantine/);
    await inCo(W, (c) => c.query("update batches set status='available' where id=$1", [b])); await go({ itemId: W.items.CASTING!, batchId: b, qty: 5 }); expect(await held(W.items.CASTING!, b1)).toBe(5);
  });
  it("two people cannot both use the last space in a bin", async () => {
    const small = await mkLoc("SMALL"); await inCo(W, (c) => put.saveRule(c, W.ctx(), { itemId: W.items.BOLT!, locationId: small, priority: 5, maxQty: 10 }));
    const r = await Promise.allSettled([go({ to: small, qty: 8 }), go({ to: small, qty: 8 })]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1); expect(await held(W.items.BOLT!, small)).toBe(8);
  });
});
describe("bin hierarchy", () => {
  it("rejects loops and cross-plant bins, and keeps locations with stock open", async () => {
    const up = (id: string, parentId: string | null, active = true) => inCo(W, (c) => put.updateLocation(c, W.ctx(), { id, parentId, isReceiving: false, active }));
    await expect(up(rack, b1)).rejects.toThrow(/inside itself/); await expect(up(rack, rack)).rejects.toThrow(/inside itself/);
    const p2 = await inCo(W, async (c) => (await c.query("insert into plants(company_id,code,name) values ($1,'P2','Nashik') returning id", [W.companyId])).rows[0].id);
    await expect(mkLoc("P2-BIN", rack, false, p2)).rejects.toThrow(/same plant/);
    await expect(up(b1, rack, false)).rejects.toThrow(/Move the stock out/); await expect(up(rack, null, false)).rejects.toThrow(/bins inside/);
  });
  it("other companies see no rules", async () => { const o = await seedCompany("putaway-other"); expect(await inCo(o, async (c) => (await c.query("select 1 from putaway_rules")).rowCount)).toBe(0); });
});
