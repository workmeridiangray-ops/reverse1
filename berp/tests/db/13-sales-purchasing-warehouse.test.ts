import { beforeAll, describe, expect, test } from "vitest";
import { as, CUST, ITEM, seed, SUP, U, WH } from "./helpers";

beforeAll(seed);
type Row = Record<string, any>;
const who = (c: any, u: keyof typeof U) => c.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U[u] })]);
const bal = async (c: any, key: string) => Number((await c.q("select balance_paise b from public.trial_balance tb join public.accounts a on a.id=tb.account_id where a.system_key=$1", [key]))[0].b);
const one = async (c: any, sql: string, p: unknown[] = []) => (await c.q(sql, p))[0] as Row;
const newItem = async (c: any, sku: string, cost = 10000, extra = "") => (await one(c, `insert into public.items (tenant_id,sku,name,cost_paise,sale_price_paise${extra ? ",reorder_level" : ""}) select app.tenant_id(),$1,$1,$2,20000${extra ? "," + extra : ""} returning id`, [sku, cost])).id as string;
const order = async (c: any, item: string, qty: number) => { const id = (await one(c, "select public.create_sales_order($1,$2,$3) id", [CUST["Kiran Stores"], WH.A, JSON.stringify([{ item_id: item, qty }])])).id as string; await c.q("select * from public.confirm_sales_order($1)", [id]); return { id, line: (await one(c, "select id from public.sales_order_lines where order_id=$1", [id])).id as string }; };
const reserved = async (c: any, line: string) => Number((await one(c, "select coalesce(sum(qty),0) q from public.reservations where so_line_id=$1", [line])).q);
const noCredit = (c: any) => c.q("update public.tenants set credit_check=false where id=app.tenant_id()");

describe("enquiry → quotation → order", () => {
  test("revisions supersede, prices are frozen, acceptance creates one order at quoted prices", async () => {
    await as("salesA", async (c) => {
      const enq = (await one(c, "select public.create_enquiry('Ravi','ravi@x.in','Needs 5 widgets') id")).id;
      const lines = (p: number) => JSON.stringify([{ item_id: ITEM["WID-1"], qty: 5, unit_price_paise: p, discount_bp: 500 }]);
      const v1 = (await one(c, "select public.create_quotation($1,$2,$3,current_date+7,'',$4) id", [CUST["Kiran Stores"], WH.A, lines(95000), enq])).id;
      expect((await one(c, "select status from public.enquiries where id=$1", [enq])).status).toBe("quoted");
      expect(await c.err("select public.accept_quotation($1)", [v1])).toMatch(/only a sent quotation/);
      await c.q("select public.send_quotation($1)", [v1]);
      const v2 = (await one(c, "select public.create_quotation($1,$2,$3,current_date+7,'',null,$4) id", [CUST["Kiran Stores"], WH.A, lines(90000), v1])).id;
      expect((await c.q("select version, status from public.quotations where id = any($1) order by version", [[v1, v2]]))).toEqual([{ version: 1, status: "superseded" }, { version: 2, status: "draft" }]);
      expect(await c.err("select public.accept_quotation($1)", [v1])).toMatch(/superseded/);
      await c.q("select public.send_quotation($1)", [v2]);
      const so = (await one(c, "select public.accept_quotation($1) id", [v2])).id;
      expect(await one(c, "select unit_price_paise p, discount_bp d, tax_rate_bp t from public.sales_order_lines where order_id=$1", [so])).toEqual({ p: 90000, d: 500, t: 1800 });
      expect((await one(c, "select status from public.enquiries where id=$1", [enq])).status).toBe("won");
      expect(await c.err("select public.accept_quotation($1)", [v2])).toMatch(/accepted/);
      expect(await c.err("select public.create_quotation($1,$2,$3,current_date-1)", [CUST["Kiran Stores"], WH.A, lines(1)])).toMatch(/in the past/);
    });
  });
});

describe("order amendments", () => {
  test("reducing frees stock for others, increasing reserves more, dispatched quantity is a floor, removal works", async () => {
    await as("ownerA", async (c) => {
      await noCredit(c);
      const it = await newItem(c, "AMD-1"); await c.q("select public.adjust_stock($1,$2,10,'opening')", [it, WH.A]);
      const a = await order(c, it, 8), b = await order(c, it, 5);
      expect([await reserved(c, a.line), await reserved(c, b.line)]).toEqual([8, 2]);
      expect(await c.err("select public.amend_sales_order($1,$2,'')", [a.id, JSON.stringify([{ line_id: a.line, qty: 4 }])])).toMatch(/reason/);
      await c.q("select public.amend_sales_order($1,$2,'customer needs fewer')", [a.id, JSON.stringify([{ line_id: a.line, qty: 4 }])]);
      expect([await reserved(c, a.line), await reserved(c, b.line)]).toEqual([4, 5]);
      await c.q("select public.amend_sales_order($1,$2,'one more')", [a.id, JSON.stringify([{ line_id: a.line, qty: 5 }, { item_id: ITEM["SVC-1"], qty: 1 }])]);
      expect(await reserved(c, a.line)).toBe(5);
      await c.q("select public.dispatch_order($1,$2)", [a.id, JSON.stringify([{ so_line_id: a.line, qty: 3 }])]);
      expect(await c.err("select public.amend_sales_order($1,$2,'too low')", [a.id, JSON.stringify([{ line_id: a.line, qty: 2 }])])).toMatch(/already dispatched/);
      const svc = (await one(c, "select id from public.sales_order_lines where order_id=$1 and item_id=$2", [a.id, ITEM["SVC-1"]])).id;
      await c.q("select public.amend_sales_order($1,$2,'settle at three')", [a.id, JSON.stringify([{ line_id: a.line, qty: 3 }, { line_id: svc, qty: 0 }])]);
      expect((await one(c, "select status from public.sales_orders where id=$1", [a.id])).status).toBe("dispatched");
      expect((await c.q("select 1 from public.order_amendments where order_id=$1", [a.id])).length).toBe(3);
      expect(await c.err("select public.amend_sales_order($1,$2,'late')", [a.id, JSON.stringify([{ line_id: a.line, qty: 9 }])])).toMatch(/cannot be amended/);
    });
  });
  test("sales staff cannot amend past the credit limit", async () => {
    await as("salesA", async (c) => {
      const cust = (await one(c, "insert into public.customers (tenant_id,name,credit_limit_paise) select app.tenant_id(),'Amend Ltd',600000 returning id")).id;
      const so = (await one(c, "select public.create_sales_order($1,$2,$3) id", [cust, WH.A, JSON.stringify([{ item_id: ITEM["SVC-1"], qty: 1 }])])).id;
      await c.q("select * from public.confirm_sales_order($1)", [so]);
      const l = (await one(c, "select id from public.sales_order_lines where order_id=$1", [so])).id;
      expect(await c.err("select public.amend_sales_order($1,$2,'double it')", [so, JSON.stringify([{ line_id: l, qty: 2 }])])).toMatch(/credit limit exceeded/);
    });
  });
});

describe("supplier quotes, acknowledgement, returns, reorders", () => {
  test("quotes compare; a dearer choice needs a reason; approval still applies", async () => {
    await as("ownerA", async (c) => {
      const it = await newItem(c, "RFQ-1");
      const s2 = (await one(c, "insert into public.suppliers (tenant_id,name) select app.tenant_id(),'Second Source' returning id")).id;
      const pr = (await one(c, "select public.create_purchase_request($1,$2,10) id", [it, WH.A])).id;
      await c.q("select public.invite_quotes($1,$2)", [pr, [SUP["Prime Components"], s2]]);
      const qs = await c.q<Row>("select id, supplier_id from public.supplier_quotes where request_id=$1", [pr]);
      const q1 = qs.find((q) => q.supplier_id === SUP["Prime Components"])!.id, q2 = qs.find((q) => q.supplier_id === s2)!.id;
      expect(await c.err("select public.choose_quote($1)", [q1])).toMatch(/has not quoted/);
      await c.q("select public.record_quote($1,9000,3)", [q1]); await c.q("select public.record_quote($1,8500,10)", [q2]);
      expect(await c.err("select public.choose_quote($1)", [q1])).toMatch(/cheaper quote/);
      await who(c, "whA"); expect(await c.err("select public.choose_quote($1,'fastest delivery')", [q1])).toMatch(/role not permitted/);
      await who(c, "purchA");
      const po = (await one(c, "select public.choose_quote($1,'fastest delivery') id", [q1])).id;
      expect(await one(c, "select l.unit_cost_paise c, p.promised_on is not null d from public.purchase_orders p join public.purchase_order_lines l on l.po_id=p.id where p.id=$1", [po])).toEqual({ c: 9000, d: true });
      await c.q("select public.acknowledge_po($1,'ACK-7',current_date+2)", [po]);
      await c.q("select public.cancel_po($1,'supplier shut down')", [po]);
      expect(await c.err("select public.receive_goods($1,'[]')", [po])).toMatch(/cancelled/);
    });
  });
  test("unbilled return re-opens the order; billed and paid return gives a debit note and refund; ledger agrees", async () => {
    await as("ownerA", async (c) => {
      const it = await newItem(c, "SRT-1", 9000);
      const pr = (await one(c, "select public.create_purchase_request($1,$2,10) id", [it, WH.A])).id;
      const po = (await one(c, "select public.approve_purchase_request($1,$2,9000) id", [pr, SUP["Prime Components"]])).id;
      const pol = (await one(c, "select id from public.purchase_order_lines where po_id=$1", [po])).id;
      const g0 = await bal(c, "grni"), i0 = await bal(c, "inventory"), k0 = await bal(c, "bank"), a0 = await bal(c, "ap");
      await c.q("select public.receive_goods($1,$2)", [po, JSON.stringify([{ po_line_id: pol, qty: 10 }])]);
      await c.q("select public.return_to_supplier($1,2,'dented')", [pol]);
      expect([(await bal(c, "grni")) - g0, (await bal(c, "inventory")) - i0]).toEqual([-72000, 72000]);
      expect((await one(c, "select status from public.purchase_orders where id=$1", [po])).status).toBe("partially_received");
      const bill = (await one(c, "select public.post_supplier_bill($1,'SI-1',72000) id", [po])).id;
      await c.q("select public.pay_supplier_bill($1,72000)", [bill]);
      expect(await c.err("select public.return_to_supplier($1,1,'late find')", [pol])).toMatch(/received and not billed/);
      expect(await c.err("select public.return_to_supplier($1,9,'too many',null,$2)", [pol, bill])).toMatch(/free to return|billed and not yet/);
      await c.q("select public.return_to_supplier($1,3,'faulty',null,$2)", [pol, bill]);
      expect(await one(c, "select paid_paise p, debited_paise d from public.supplier_bills where id=$1", [bill])).toEqual({ p: 45000, d: 27000 });
      expect([(await bal(c, "bank")) - k0, (await bal(c, "ap")) - a0, (await bal(c, "inventory")) - i0]).toEqual([-45000, 0, 45000]);
    });
  });
  test("reorder run tops up once and does not repeat", async () => {
    await as("whA", async (c) => {
      await who(c, "ownerA"); const it = await newItem(c, "ROP-1", 100, "5"); await c.q("select public.adjust_stock($1,$2,3,'opening')", [it, WH.A]); await who(c, "whA");
      expect((await one(c, "select public.request_reorders() n")).n).toBeGreaterThanOrEqual(1);
      expect((await one(c, "select qty from public.purchase_requests where item_id=$1", [it])).qty).toBe(7);
      expect((await one(c, "select public.request_reorders() n")).n).toBe(0);
    });
  });
});

describe("bins, pick & pack, counts", () => {
  test("putaway → pick from bins → pack → ship keeps bins and stock in step", async () => {
    await as("ownerA", async (c) => {
      await noCredit(c);
      const it = await newItem(c, "BIN-1"); await c.q("select public.adjust_stock($1,$2,10,'opening')", [it, WH.A]);
      const b1 = (await one(c, "select public.create_bin($1,'a-01') id", [WH.A])).id, b2 = (await one(c, "select public.create_bin($1,'a-02') id", [WH.A])).id;
      expect(await c.err("select public.putaway($1,$2,11)", [it, b1])).toMatch(/only 10/);
      await c.q("select public.putaway($1,$2,4)", [it, b1]); await c.q("select public.putaway($1,$2,5)", [it, b2]); await c.q("select public.putaway($1,$2,1,$3)", [it, b1, b2]);
      const o = await order(c, it, 7);
      const pk = (await one(c, "select public.create_pick($1) id", [o.id])).id;
      expect(await c.err("select public.create_pick($1)", [o.id])).toMatch(/already has a pick/);
      const pl = await c.q<Row>("select l.id, b.code, l.qty from public.pick_lines l join public.bins b on b.id=l.bin_id where pick_id=$1 order by b.code", [pk]);
      expect(pl.map((l) => [l.code, l.qty])).toEqual([["A-01", 5], ["A-02", 2]]);
      expect(await c.err("select public.ship_pick($1)", [pk])).toMatch(/pack the goods/);
      await c.q("select public.confirm_pick($1,$2)", [pk, JSON.stringify([{ id: pl[1]!.id, picked: 1 }])]);
      await c.q("select public.pack_pick($1,2,3.5)", [pk]); await c.q("select public.ship_pick($1,'AWB9')", [pk]);
      expect(await one(c, "select status, (select qty_dispatched from public.sales_order_lines where id=$2) q from public.sales_orders where id=$1", [o.id, o.line])).toEqual({ status: "partially_dispatched", q: 6 });
      expect((await c.q<Row>("select bin_code, qty from public.bin_stock where item_id=$1", [it]))).toEqual([{ bin_code: "A-02", qty: 3 }]);
      await c.q("select public.dispatch_order($1,$2)", [o.id, JSON.stringify([{ so_line_id: o.line, qty: 1 }])]); // direct dispatch still allowed
      await c.q("select public.adjust_stock($1,$2,-2,'breakage')", [it, WH.A]);
      const held = await one(c, "select on_hand, (select coalesce(sum(qty),0) from public.bin_stock where item_id=$1) b from public.stock_levels where item_id=$1 and warehouse_id=$2", [it, WH.A]);
      expect(held).toEqual({ on_hand: 1, b: 1 });
    });
  });
  test("a count posts only differences, survives movements made meanwhile, and needs a manager", async () => {
    await as("ownerA", async (c) => {
      const it = await newItem(c, "CNT-1"); await c.q("select public.adjust_stock($1,$2,10,'opening')", [it, WH.A]);
      const cn = (await one(c, "select public.start_count($1) id", [WH.A])).id;
      expect(await c.err("select public.start_count($1)", [WH.A])).toMatch(/already open/);
      const l = await one(c, "select id, system_qty from public.stock_count_lines where count_id=$1 and item_id=$2", [cn, it]);
      await c.q("select public.adjust_stock($1,$2,5,'arrived during count')", [it, WH.A]);
      await c.q("select public.save_count($1,$2)", [cn, JSON.stringify([{ id: l.id, counted: 8 }])]);
      await who(c, "whA"); expect(await c.err("select public.post_count($1)", [cn])).toMatch(/role not permitted/);
      await who(c, "managerA"); expect((await one(c, "select public.post_count($1) n", [cn])).n).toBe(1);
      expect((await one(c, "select on_hand from public.stock_levels where item_id=$1 and warehouse_id=$2", [it, WH.A])).on_hand).toBe(13);
    });
  });
  test("other companies see none of it", async () => {
    await as("ownerA", async (c) => {
      await c.q("select public.create_bin($1,'ISO-1')", [WH.A]); await c.q("select public.create_enquiry('Iso','','isolation check')");
      await who(c, "ownerB");
      for (const t of ["bins", "enquiries", "quotations", "supplier_quotes", "stock_counts", "bin_moves", "bin_stock"]) expect(await c.q(`select 1 from public.${t} where tenant_id <> app.tenant_id()`), t).toHaveLength(0);
      expect(await c.err("select public.create_bin($1,'X')", [WH.A])).toMatch(/foreign key/);
    });
  });
});
