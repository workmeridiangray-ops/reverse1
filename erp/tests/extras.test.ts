import { describe, it, expect, afterAll } from "vitest";
import { makeCompany, seedCatalog, T, addUser } from "./helpers";
import { pool } from "@/lib/db";
import { resolveLines } from "@/lib/erp/lines";
import { createOrderRaw, confirmOrder } from "@/lib/erp/sales";
import { createPO, submitPO, receiveGoods, recordBill } from "@/lib/erp/procurement";
import { dispatchOrder, requestReturn, inspectReturn } from "@/lib/erp/fulfilment";
import { createRfq, recordRfqQuote, comparison, awardRfq, createPickList, advancePick, createReplacement, createEnquiry, gstSplit } from "@/lib/erp/extras";
import { moveStock } from "@/lib/erp/inventory";
import { today } from "@/lib/erp/ledger";
afterAll(() => pool.end());

describe("RFQ and comparison", () => {
  it("compares supplier quotes, requires a reason to skip the lowest, and awards a PO at quoted prices", async () => {
    const co = await makeCompany(); const { item, sup } = await seedCatalog(co);
    const sup2 = (await T(co, (db) => db.query("insert into suppliers(tenant_id,code,name) values ($1,'S2','Cheaper Co') returning id", [co.tenantId]))).rows[0].id;
    await expect(T(co, (db) => createRfq(db, co.ctx, { branchId: co.branchId, supplierIds: [sup], lines: [{ itemId: item, qty: 10000 }] }))).rejects.toThrow(/at least two/);
    const rfq = await T(co, (db) => createRfq(db, co.ctx, { branchId: co.branchId, supplierIds: [sup, sup2], lines: [{ itemId: item, qty: 10000 }] }));
    const lineId = (await T(co, (db) => db.query("select id from rfq_lines where rfq_id=$1", [rfq.id]))).rows[0].id;
    await T(co, (db) => recordRfqQuote(db, co.ctx, rfq.id, sup, { [lineId]: 6000 }, 5));
    await T(co, (db) => recordRfqQuote(db, co.ctx, rfq.id, sup2, { [lineId]: 5500 }, 12));
    await expect(T(co, (db) => recordRfqQuote(db, co.ctx, rfq.id, sup, {}, 5))).rejects.toThrow(/every line/);
    const c = await T(co, (db) => comparison(db, co.tenantId, rfq.id)); expect(c.best).toBe(sup2); expect(c.totals.find((t) => t.id === sup)!.total).toBe(60000);
    await expect(T(co, (db) => awardRfq(db, co.ctx, rfq.id, sup, co.warehouseId, ""))).rejects.toThrow(/not the lowest/);
    const po = await T(co, (db) => awardRfq(db, co.ctx, rfq.id, sup2, co.warehouseId, ""));
    const l = (await T(co, (db) => db.query("select unit_cost_paise, qty from purchase_order_lines where order_id=$1", [po.id]))).rows[0]; expect(l).toMatchObject({ unit_cost_paise: 5500, qty: 10000 });
    await expect(T(co, (db) => awardRfq(db, co.ctx, rfq.id, sup2, co.warehouseId, ""))).rejects.toThrow(/not open/);
  });
});
describe("configurable tolerance, pick/pack, replacement, enquiry, GST split", () => {
  it("uses the company's price tolerance", async () => {
    const co = await makeCompany(); const { item, sup } = await seedCatalog(co);
    await T(co, (db) => db.query("update tenants set setup = setup || '{\"match_tolerance\":{\"qtyBps\":0,\"priceBps\":1000}}'::jsonb where id=$1", [co.tenantId]));
    const rl = await T(co, (db) => resolveLines(db, co.tenantId, [{ itemId: item, qty: "10" }], { kind: "purchase" }));
    const po = await T(co, async (db) => { const p = await createPO(db, co.ctx, { supplierId: sup, branchId: co.branchId, warehouseId: co.warehouseId, lines: rl }); await submitPO(db, co.ctx, p.id); return p; });
    const pol = (await T(co, (db) => db.query("select id from purchase_order_lines where order_id=$1", [po.id]))).rows[0].id;
    await T(co, (db) => receiveGoods(db, co.ctx, po.id, [{ poLineId: pol, qty: 10000 }]));
    const b = await T(co, (db) => recordBill(db, co.ctx, { orderId: po.id, supplierRef: "T1", billDate: today(), lines: [{ poLineId: pol, qty: 5000, unitCostPaise: 6500 }] }));   // +8.3% < 10%
    expect(b.exception).toBe(false);
    const putaway = (await T(co, (db) => db.query("select status from putaways"))).rows; expect(putaway).toHaveLength(1);
  });
  it("enforces pick & pack when required, then lets dispatch through; replacement is no-charge and single", async () => {
    const co = await makeCompany(); const { item, cust } = await seedCatalog(co);
    await T(co, (db) => moveStock(db, { tenantId: co.tenantId, userId: co.userId, itemId: item, warehouseId: co.warehouseId, delta: 10000, kind: "opening", unitCost: 6000, docType: "opening", docId: co.tenantId, docLineId: item }));
    await T(co, (db) => db.query("update tenants set setup = setup || '{\"require_pick_pack\":true}'::jsonb where id=$1", [co.tenantId]));
    const lines = await T(co, (db) => resolveLines(db, co.tenantId, [{ itemId: item, qty: "4" }], { kind: "sale", customerId: cust }));
    const o = await T(co, async (db) => { const x = await createOrderRaw(db, co.ctx, { customerId: cust, branchId: co.branchId, warehouseId: co.warehouseId, lines }); await confirmOrder(db, co.ctx, x.id); return x; });
    const lid = (await T(co, (db) => db.query("select id from sales_order_lines where order_id=$1", [o.id]))).rows[0].id;
    await expect(T(co, (db) => dispatchOrder(db, co.ctx, o.id, [{ lineId: lid, qty: 4000 }]))).rejects.toThrow(/picking and packing/);
    const pid = await T(co, (db) => createPickList(db, co.ctx, o.id));
    await expect(T(co, (db) => createPickList(db, co.ctx, o.id))).rejects.toThrow(/already exists/);
    await expect(T(co, (db) => advancePick(db, co.ctx, pid, "packed", 1))).rejects.toThrow(/picked before/);
    await T(co, (db) => advancePick(db, co.ctx, pid, "picked")); await expect(T(co, (db) => advancePick(db, co.ctx, pid, "packed"))).rejects.toThrow(/packages/);
    await T(co, (db) => advancePick(db, co.ctx, pid, "packed", 2));
    await T(co, (db) => dispatchOrder(db, co.ctx, o.id, [{ lineId: lid, qty: 4000 }]));
    expect((await T(co, (db) => db.query("select status from pick_lists where id=$1", [pid]))).rows[0].status).toBe("dispatched");
    const ret = await T(co, (db) => requestReturn(db, co.ctx, lid, 1000, "faulty")); await T(co, (db) => inspectReturn(db, co.ctx, ret.id, "reject", "broken"));
    const rep = await T(co, (db) => createReplacement(db, co.ctx, ret.id)); expect((await T(co, (db) => db.query("select total_paise from sales_orders where id=$1", [rep.id]))).rows[0].total_paise).toBe(0);
    await expect(T(co, (db) => createReplacement(db, co.ctx, ret.id))).rejects.toThrow(/already exists/);
  });
  it("logs enquiries and splits GST for display", async () => {
    const co = await makeCompany(); await expect(T(co, (db) => createEnquiry(db, co.ctx, { subject: "x" }))).rejects.toThrow(/customer or enter/);
    expect((await T(co, (db) => createEnquiry(db, co.ctx, { contactName: "Walk-in", subject: "Need 50 pens" }))).number).toMatch(/^ENQ-/);
    expect(gstSplit(181, "27ABCDE1234F1Z5", "27ZZZZZ9999Z1Z1")).toEqual({ kind: "intra", cgst: 90, sgst: 91 });
    expect(gstSplit(181, "27ABCDE1234F1Z5", "29ZZZZZ9999Z1Z1")).toEqual({ kind: "inter", igst: 181 }); expect(gstSplit(181, null, "27X").kind).toBe("unknown");
    void addUser;
  });
});
