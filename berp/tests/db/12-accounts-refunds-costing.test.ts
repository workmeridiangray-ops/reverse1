import { beforeAll, describe, expect, test } from "vitest";
import { admin, as, CUST, fails, ITEM, seed, SUP, TENANT, U, WH } from "./helpers";

beforeAll(seed);
type Row = Record<string, any>;
const who = (c: any, u: keyof typeof U, extra = {}) => c.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U[u], ...extra })]);
const bal = async (c: any, key: string) => Number((await c.q("select balance_paise b from public.trial_balance tb join public.accounts a on a.id=tb.account_id where a.system_key=$1", [key]))[0].b);

describe("invitations", () => {
  test("owner invites; only the invited email can accept, once; the link is stored hashed", async () => {
    expect(await fails("managerA", "select public.create_invitation('a@b.co','sales')")).toMatch(/role not permitted/);
    await as("ownerA", async (c) => {
      expect(await c.err("select public.create_invitation('salesA@example.test','sales')")).toMatch(/already in this workspace/);
      const first = (await c.q<Row>("select public.create_invitation('Outsider@Example.test','sales') t"))[0]!.t;
      const token = (await c.q<Row>("select public.create_invitation('outsider@example.test','accountant') t"))[0]!.t; // replaces the first
      expect(await c.err("select token_hash from public.invitations")).toMatch(/permission denied/);
      expect((await c.q<Row>("select * from public.invitation_info($1)", [token]))[0]).toMatchObject({ company: "Acme Traders", role: "accountant", state: "open" });
      expect((await c.q<Row>("select state from public.invitation_info($1)", [first]))[0]!.state).toBe("revoked");
      await who(c, "ownerB");
      expect(await c.err("select public.accept_invitation($1)", [token])).toMatch(/is for outsider@example.test/);
      await who(c, "outsider");
      expect(await c.err("select public.accept_invitation($1)", [first])).toMatch(/withdrawn/);
      expect(await c.err("select public.accept_invitation('nope')")).toMatch(/not valid/);
      await c.q("select public.accept_invitation($1)", [token]);
      expect((await c.q("select 1 from public.customers")).length).toBeGreaterThan(0);
      expect(await c.err("select public.accept_invitation($1)", [token])).toMatch(/already used/);
    });
  });
});

describe("second factor and read-only", () => {
  test("a verified authenticator hides all data until the session reaches aal2", async () => {
    await admin("insert into auth.mfa_factors (user_id, status) values ($1,'verified')", [U.managerA]);
    try {
      await as("managerA", async (c) => {
        expect(await c.q("select 1 from public.customers")).toHaveLength(0);
        expect(await c.err("select public.create_project('x y',null,0)")).toMatch(/no active workspace/);
        await who(c, "managerA", { aal: "aal2" });
        expect((await c.q("select 1 from public.customers")).length).toBeGreaterThan(0);
      });
    } finally { await admin("delete from auth.mfa_factors"); }
  });
  test("people see only their own sessions", async () => {
    await admin("insert into auth.sessions (user_id, user_agent, ip) values ($1,'Firefox','10.0.0.1'), ($2,'Chrome','10.0.0.2')", [U.salesA, U.ownerB]);
    expect((await as("salesA", (c) => c.q<Row>("select user_agent from public.my_sessions()"))).map((r) => r.user_agent)).toEqual(["Firefox"]);
    await admin("delete from auth.sessions");
  });
  test("a suspended workspace cannot change master data", async () => {
    await admin("update public.tenants set status='suspended' where id=$1", [TENANT.B]);
    expect(await fails("ownerB", "insert into public.customers (tenant_id,name) select app.tenant_id(),'x'")).toMatch(/suspended/);
    await admin("update public.tenants set status='active' where id=$1", [TENANT.B]);
  });
  test("roles can be changed by the owner, not on yourself", async () => {
    await as("ownerA", async (c) => {
      expect(await c.err("select public.set_member_role($1,'viewer')", [U.ownerA])).toMatch(/own role/);
      await c.q("select public.set_member_role($1,'viewer')", [U.salesA]);
      expect((await c.q<Row>("select role from public.memberships where user_id=$1 and tenant_id=app.tenant_id()", [U.salesA]))[0]!.role).toBe("viewer");
    });
  });
});

describe("refunds", () => {
  test("a fully paid invoice can be credited and refunded in one step; books and balance agree", async () => {
    await as("ownerA", async (c) => {
      const so = (await c.q<Row>("select public.create_sales_order($1,$2,$3) id", [CUST["Kiran Stores"], WH.A, JSON.stringify([{ item_id: ITEM["SVC-1"], qty: 2 }])]))[0]!.id;
      await c.q("select * from public.confirm_sales_order($1)", [so]);
      const line = (await c.q<Row>("select id from public.sales_order_lines where order_id=$1", [so]))[0]!.id;
      await c.q("select public.dispatch_order($1,$2)", [so, JSON.stringify([{ so_line_id: line, qty: 2 }])]);
      const inv = (await c.q<Row>("select public.invoice_order($1) id", [so]))[0]!.id;
      const il = (await c.q<Row>("select id from public.invoice_lines where invoice_id=$1", [inv]))[0]!.id;
      await c.q("select public.record_payment($1,'bank',$2)", [CUST["Kiran Stores"], JSON.stringify([{ invoice_id: inv, amount_paise: 1180000 }])]);
      const b0 = { ar: await bal(c, "ar"), bank: await bal(c, "bank"), sales: await bal(c, "sales") };
      const one = JSON.stringify([{ invoice_line_id: il, qty: 1 }]);
      expect(await c.err("select public.credit_and_refund($1,$2,'twice',false,'bank')", [inv, JSON.stringify([{ invoice_line_id: il, qty: 1 }, { invoice_line_id: il, qty: 2 }])])).not.toBe("");
      await c.q("select public.credit_and_refund($1,$2,'job cancelled',false,'bank','UTR9')", [inv, one]);
      expect((await bal(c, "bank")) - b0.bank).toBe(-590000);
      expect((await bal(c, "ar")) - b0.ar).toBe(0);
      expect((await bal(c, "sales")) - b0.sales).toBe(500000);
      expect((await c.q<Row>("select paid_paise p, credited_paise c, status from public.invoices where id=$1", [inv]))[0]).toMatchObject({ p: 590000, c: 590000, status: "paid" });
      await who(c, "salesA");
      expect(await c.err("select public.credit_and_refund($1,$2,'again',false,'bank')", [inv, one])).toMatch(/role not permitted/);
    });
  });
});

describe("costing and repeat bills", () => {
  test("two receipts on one order: each bill covers only its own receipt and GRNI returns to zero", async () => {
    await as("ownerA", async (c) => {
      await c.q("update public.tenants set credit_check=false where id=app.tenant_id()");
      const item = (await c.q<Row>("insert into public.items (tenant_id,sku,name,cost_paise) select app.tenant_id(),'AVG-1','Avg',10000 returning id"))[0]!.id;
      await c.q("select public.adjust_stock($1,$2,10,'opening')", [item, WH.A]);
      const so = (await c.q<Row>("select public.create_sales_order($1,$2,$3) id", [CUST["Kiran Stores"], WH.A, JSON.stringify([{ item_id: item, qty: 20 }])]))[0]!.id;
      await c.q("select * from public.confirm_sales_order($1)", [so]);
      await c.q("select public.request_shortage_purchases($1)", [so]);
      const pr = (await c.q<Row>("select id from public.purchase_requests where item_id=$1", [item]))[0]!.id;
      const po = (await c.q<Row>("select public.approve_purchase_request($1,$2,16000) id", [pr, SUP["Prime Components"]]))[0]!.id;
      const pol = (await c.q<Row>("select id from public.purchase_order_lines where po_id=$1", [po]))[0]!.id;
      const g0 = await bal(c, "grni");
      await c.q("select public.receive_goods($1,$2)", [po, JSON.stringify([{ po_line_id: pol, qty: 5 }])]);
      expect((await c.q<Row>("select cost_paise c from public.items where id=$1", [item]))[0]!.c).toBe(12000); // (10×100 + 5×160) / 15
      await c.q("select public.post_supplier_bill($1,'A-1',80000)", [po]);
      expect(await c.err("select public.post_supplier_bill($1,'A-2',80000)", [po])).toMatch(/not billed already/);
      await c.q("select public.receive_goods($1,$2)", [po, JSON.stringify([{ po_line_id: pol, qty: 5 }])]);
      await c.q("select public.post_supplier_bill($1,'A-2',80000)", [po]);
      expect((await bal(c, "grni")) - g0).toBe(0);
      expect((await c.q<Row>("select cost_paise c from public.items where id=$1", [item]))[0]!.c).toBe(13000); // (15×120 + 5×160) / 20
      expect(await c.err("update public.items set cost_paise=1 where id=$1", [item])).toMatch(/Revalue stock/);
      const i0 = await bal(c, "inventory");
      await c.q("select public.revalue_item($1,12500,'market price drop')", [item]);
      expect((await bal(c, "inventory")) - i0).toBe(-10000);
    });
  });
});
