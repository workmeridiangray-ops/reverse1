import { beforeAll, describe, expect, test } from "vitest";
import { admin, as, CUST, fails, ITEM, pool, seed, TENANT, U, WH } from "./helpers";

beforeAll(seed);
type Row = Record<string, any>;
const who = (c: any, u: keyof typeof U) => c.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U[u] })]);
const one = async (c: any, sql: string, p: unknown[] = []) => (await c.q(sql, p))[0] as Row;
const bal = async (c: any, key: string) => Number((await one(c, "select balance_paise b from public.trial_balance tb join public.accounts a on a.id=tb.account_id where a.system_key=$1", [key])).b);

describe("finance", () => {
  test("opening balances load against equity; the balance sheet balances; control accounts are protected", async () => {
    await as("ownerA", async (c) => {
      const eq0 = await bal(c, "equity"), ar0 = await bal(c, "ar"), inv0 = await bal(c, "inventory");
      const J = JSON.stringify;
      expect(await c.err("select public.import_opening('customer',current_date,$1)", [J([{ party: "Nobody", ref: "1", date: "2026-01-01", amount_paise: 5 }])])).toMatch(/row 1: customer "Nobody" not found/);
      await c.q("select public.import_opening('customer',current_date,$1)", [J([{ party: "kiran stores", ref: "A-9", date: "2026-01-01", amount_paise: 50000 }])]);
      await c.q("insert into public.items (tenant_id,sku,name) select app.tenant_id(),'OPN-1','Opening item'");
      await c.q("select public.import_opening('stock',current_date,$1)", [J([{ sku: "opn-1", warehouse: "main", qty: "4", cost_paise: 2500 }])]);
      expect(await c.err("select public.import_opening('account',current_date,$1)", [J([{ code: "1200", debit: 5 }])])).toMatch(/comes from the customer, supplier and stock/);
      await c.q("select public.import_opening('account',current_date,$1)", [J([{ code: "1000", debit: 300000 }])]);
      expect(await c.err("select public.import_opening('account',current_date,$1)", [J([{ code: "1000", debit: 1 }])])).toMatch(/already entered/);
      expect([(await bal(c, "ar")) - ar0, (await bal(c, "inventory")) - inv0, (await bal(c, "equity")) - eq0]).toEqual([50000, 10000, -360000]);
      const inv = await one(c, "select id, number from public.invoices where is_opening"); expect(inv.number).toBe("OB-A-9");
      await c.q("select public.record_payment($1,'bank',$2)", [CUST["Kiran Stores"], J([{ invoice_id: inv.id, amount_paise: 50000 }])]);
      expect((await one(c, "select sum(balance_paise)::bigint s from public.account_balances(null, current_date)")).s).toBe(0);
    });
  });
  test("expenses post to the chosen account, and the ledger shows a running balance", async () => {
    await as("acctA", async (c) => {
      const rent = (await one(c, "insert into public.accounts (tenant_id,code,name,type) select app.tenant_id(),'5290','Rent','expense' returning id")).id;
      await c.q("select public.record_expense($1,current_date,'Office rent',100000,18000)", [rent]);
      await c.q("select public.record_expense($1,current_date,'Store rent',50000,0)", [rent]);
      expect((await c.q<Row>("select running_paise r from public.account_ledger($1,current_date,current_date)", [rent])).map((r) => r.r)).toEqual([100000, 150000]);
      const bank = (await one(c, "select id from public.accounts where system_key='bank'")).id;
      expect(await c.err("select public.record_expense($1,current_date,'wrong acct',5,0)", [bank])).toMatch(/expense account/);
      await who(c, "salesA"); expect(await c.q("select * from public.account_balances(null,current_date) where balance_paise <> 0")).toHaveLength(0);
    });
  });
});

describe("projects and people", () => {
  test("tasks: assignee notified and may progress only their own; offboarding returns tasks and lists equipment", async () => {
    await as("ownerA", async (c) => {
      const p = (await one(c, "select public.create_project('Tasks',null,0) id")).id;
      const t = (await one(c, "select public.add_task($1,'Measure site',$2,current_date+1) id", [p, U.salesA])).id;
      await who(c, "salesA");
      expect((await one(c, "select title from public.notifications")).title).toBe("You were assigned: Measure site");
      await c.q("select public.set_task($1,'doing')", [t]);
      await who(c, "whA"); expect(await c.err("select public.set_task($1,'done')", [t])).toMatch(/only the assignee/);
      expect(await c.q("select 1 from public.notifications")).toHaveLength(0);
      await who(c, "ownerA");
      const e = (await one(c, "insert into public.employees (tenant_id,code,full_name,user_id,joined_on) select app.tenant_id(),'T9','Tess Quill',$1,current_date-30 returning id", [U.salesA])).id;
      expect((await c.q("select 1 from public.checklist_items where phase='joining'")).length).toBe(4);
      const a = (await one(c, "select public.register_asset('LAP-1','Laptop','IT',null,0,null,null) id")).id; await c.q("select public.assign_asset($1,$2)", [a, e]);
      await c.q("select public.mark_attendance($1)", [JSON.stringify([{ code: "t9", day: new Date().toISOString().slice(0, 10), status: "present", hours: "8" }])]);
      expect(await c.err("select public.mark_attendance($1)", [JSON.stringify([{ code: "T9", day: "2001-01-01", status: "present" }])])).toMatch(/not employed/);
      await c.q("select public.add_shift($1,current_date,'09:00','17:00')", [e]);
      expect(await c.err("select public.add_shift($1,current_date,'16:00','20:00')", [e])).toMatch(/overlaps/);

      await who(c, "salesA"); expect((await c.q("select 1 from public.attendance")).length).toBe(1);
      await who(c, "whA"); expect(await c.q("select 1 from public.attendance")).toHaveLength(0);
      await who(c, "ownerA"); await c.q("select public.offboard_employee($1,current_date)", [e]);
      expect((await c.q<Row>("select title from public.checklist_items where phase='exit'")).map((r) => r.title)).toContain("Return LAP-1 Laptop");
      expect((await one(c, "select assignee from public.project_tasks where id=$1", [t])).assignee).toBeNull();
    });
  });
});

describe("notifications and attachments", () => {
  test("preferences decide the channel; e-mail queue is service-only", async () => {
    await as("managerA", async (c) => {
      await c.q("select public.set_notification_pref('stock',false,true)");
      await who(c, "whA"); await c.q("select public.create_purchase_request($1,$2,1)", [ITEM["WID-1"], WH.A]);
      expect(await c.err("select * from public.claim_notification_emails(5)")).toMatch(/permission denied/);
      await who(c, "managerA"); expect(await one(c, "select read_at is not null r, email_state e from public.notifications where kind='stock'")).toEqual({ r: true, e: "pending" });
    });
  });
  test("files are type- and size-limited, follow the record's privacy, and never cross companies", async () => {
    await as("ownerA", async (c) => {
      const b = Buffer.from("hello").toString("base64");
      expect(await c.err("select public.add_attachment('customer',$1,'x.html','text/html',$2)", [CUST["Kiran Stores"], b])).toMatch(/not allowed/);
      expect(await c.err("select public.add_attachment('customer',$1,'../x.txt','text/plain',$2)", [CUST["Kiran Stores"], b])).toMatch(/check|violates/);
      expect(await c.err("select public.add_attachment('customer',gen_random_uuid(),'x.txt','text/plain',$1)", [b])).toMatch(/record not found/);
      expect(await c.err("select public.add_attachment('customer',$1,'big.txt','text/plain',encode(convert_to(repeat('a',3145729),'utf8'),'base64'))", [CUST["Kiran Stores"]])).toMatch(/3 MB/);
      const id = (await one(c, "select public.add_attachment('customer',$1,'x.txt','text/plain',$2) id", [CUST["Kiran Stores"], b])).id;
      const e = (await one(c, "insert into public.employees (tenant_id,code,full_name) select app.tenant_id(),'P1','Priv Person' returning id")).id;
      const priv = (await one(c, "select public.add_attachment('employee',$1,'id.pdf','application/pdf',$2) id", [e, b])).id;
      await who(c, "salesA");
      expect(await one(c, "select name, base64 from public.read_attachment($1)", [id])).toEqual({ name: "x.txt", base64: b });
      expect(await c.q("select * from public.read_attachment($1)", [priv])).toHaveLength(0);
      expect(await c.err("select public.remove_attachment($1)", [id])).toMatch(/uploader or a manager/);
      await who(c, "ownerB"); expect(await c.q("select * from public.read_attachment($1)", [id])).toHaveLength(0);
    });
  });
  test("saved views are personal", async () => {
    await as("salesA", async (c) => {
      await c.q("insert into public.saved_views (tenant_id,user_id,page,name,query) select app.tenant_id(), auth.uid(),'/app/sales','Drafts','status=draft'");
      expect(await c.err("insert into public.saved_views (tenant_id,user_id,page,name,query) select app.tenant_id(), $1,'/app/sales','x','y'", [U.ownerA])).toMatch(/row-level security/);
      await who(c, "ownerA"); expect(await c.q("select 1 from public.saved_views")).toHaveLength(0);
    });
  });
});

describe("platform", () => {
  test("support sees nothing without the customer's grant, only diagnostics with it, and every look is logged", async () => {
    await as("platform", async (c) => {
      expect(await c.err("select public.support_view($1)", [TENANT.A])).toMatch(/has not allowed/);
      await who(c, "managerA"); expect(await c.err("select public.grant_support('look at stock',4)")).toMatch(/only the owner/);
      await who(c, "ownerA"); await c.q("select public.grant_support('look at stock',4)");
      await who(c, "platform"); const v = (await one(c, "select public.support_view($1) v", [TENANT.A])).v;
      expect(v.books_balance).toBe(true); expect(JSON.stringify(v)).not.toContain("Kiran");
      await who(c, "ownerA"); expect((await c.q("select 1 from public.audit_log where action='SUPPORT_VIEW'")).length).toBe(1);
      await c.q("select public.revoke_support()"); await who(c, "platform"); expect(await c.err("select public.support_view($1)", [TENANT.A])).toMatch(/has not allowed/);
    });
  });
  test("platform duties are separated", async () => {
    await as("platform", async (c) => {
      expect(await c.err("select public.admin_set_staff('ownerb@example.test','nope')")).toMatch(/check|violates/);
      await c.q("select public.admin_set_staff('ownerb@example.test','support')");
      await who(c, "ownerB");
      expect(await c.err("select public.admin_set_tenant_status($1,'suspended','test')", [TENANT.A])).toMatch(/does not allow/);
      expect(await c.err("select * from public.admin_coupons()")).toMatch(/does not allow/);
      await c.q("select * from public.admin_failed_jobs()");
      await who(c, "salesA"); expect(await c.err("select * from public.admin_leads()")).toMatch(/platform admins only/);
    });
  });
  test("coupons: plan-bound, limited, counted once per company", async () => {
    await as("platform", async (c) => {
      await c.q("select public.admin_save_coupon('LAUNCH20','20% off','offer_1','growth',current_date+5,1)");
      await who(c, "ownerA");
      expect(await c.err("select public.redeem_coupon('launch20','starter')")).toMatch(/growth plan/);
      expect((await one(c, "select public.redeem_coupon('launch20','growth') o")).o).toBe("offer_1"); await c.q("select public.redeem_coupon('launch20','growth')");
      await who(c, "ownerB"); expect(await c.err("select public.redeem_coupon('LAUNCH20','growth')")).toMatch(/fully used/);
    });
  });
  test("closing makes the workspace read-only at once, keeps it readable, and can be undone", async () => {
    await as("ownerB", async (c) => {
      expect(await c.err("select public.close_workspace('wrong')")).toMatch(/exactly/);
      await c.q("select public.close_workspace('Bharat Supplies')");
      expect(await c.err("insert into public.customers (tenant_id,name) select app.tenant_id(),'x'")).toMatch(/closing/);
      expect(await c.q("select 1 from public.accounts")).toHaveLength(16);
      await c.q("select public.keep_workspace()"); await c.q("insert into public.customers (tenant_id,name) select app.tenant_id(),'x'");
    });
  });
  test("public site: leads can be sent but not read; policies, incidents readable; throttled", async () => {
    const conn = await pool.connect();
    try {
      await conn.query("begin"); await conn.query("set local role anon");
      for (let i = 0; i < 3; i++) await conn.query("select public.submit_lead('demo','Ana Bell','ana@x.in','Co','hi')");
      await conn.query("savepoint s"); await expect(conn.query("select public.submit_lead('demo','Ana Bell','ana@x.in','Co','hi')")).rejects.toThrow(/already have/); await conn.query("rollback to s");
      await conn.query("savepoint s2"); await expect(conn.query("select * from public.leads")).rejects.toThrow(/permission denied/); await conn.query("rollback to s2");
      await conn.query("select * from public.incidents"); await conn.query("select * from public.policy_pages");
      await conn.query("savepoint s3"); await expect(conn.query("select public.create_enquiry('a','b','ccc')")).rejects.toThrow(/permission denied/);
    } finally { await conn.query("rollback"); conn.release(); }
  });
  test("every public table has row-level security on", async () => {
    expect(await admin("select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' and not relrowsecurity")).toEqual([]);
    expect(await admin("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and has_function_privilege('anon', p.oid, 'execute') order by 1")).toEqual([{ proname: "invitation_info" }, { proname: "submit_lead" }]);
    expect(await fails("ownerA", "select * from public.coupons")).toMatch(/permission denied/);
  });
});
