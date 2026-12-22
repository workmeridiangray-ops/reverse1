import { beforeAll, describe, expect, test } from "vitest";
import { as, CUST, ITEM, seed, U, WH } from "./helpers";

beforeAll(seed);
type Row = Record<string, any>;
const who = (c: any, u: keyof typeof U) => c.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U[u] })]);

describe("custom fields", () => {
  test("only the owner defines fields; keys are slugs; select needs options; at most 10 active", async () => {
    await as("managerA", async (c) => expect(await c.err("select public.save_custom_field('customer','region','Region','text',null,false)")).toMatch(/role not permitted/));
    await as("ownerA", async (c) => {
      expect(await c.err("select public.save_custom_field('customer','Bad Key','Region','text',null,false)")).toMatch(/check|violates/);
      expect(await c.err("select public.save_custom_field('customer','tier','Tier','select',null,false)")).toMatch(/check|violates/);
      expect(await c.err("select public.save_custom_field('warehouse','x','X','text',null,false)")).toMatch(/check|violates/);
      for (let i = 0; i < 10; i++) await c.q("select public.save_custom_field('item',$1,$2,'text',null,false)", ["f" + i, "Field " + i]);
      expect(await c.err("select public.save_custom_field('item','f10','Field 10','text',null,false)")).toMatch(/at most 10/);
    });
  });

  test("values are validated by type, unknown keys are refused, required fields are enforced on insert only", async () => {
    await as("ownerA", async (c) => {
      await c.q("select public.save_custom_field('customer','region','Region','select',array['North','South'],true)");
      await c.q("select public.save_custom_field('customer','since','Customer since','date',null,false)");
      await c.q("select public.save_custom_field('customer','score','Score','number',null,false)");
      await c.q("select public.save_custom_field('customer','vip','VIP','checkbox',null,false)");
      await c.q("select public.save_custom_field('customer','note','Note','text',null,false)");
      expect(await c.err("insert into public.customers (tenant_id, name) select app.tenant_id(), 'No region'")).toMatch(/Region is required/);
      expect(await c.err(`insert into public.customers (tenant_id, name, custom) select app.tenant_id(), 'X', '{"region":"East"}'`)).toMatch(/must be one of: North, South/);
      expect(await c.err(`insert into public.customers (tenant_id, name, custom) select app.tenant_id(), 'X', '{"region":"North","since":"2026-02-30"}'`)).toMatch(/not a real date/);
      expect(await c.err(`insert into public.customers (tenant_id, name, custom) select app.tenant_id(), 'X', '{"region":"North","score":"high"}'`)).toMatch(/must be a number/);
      expect(await c.err(`insert into public.customers (tenant_id, name, custom) select app.tenant_id(), 'X', '{"region":"North","vip":"yes"}'`)).toMatch(/yes or no/);
      expect(await c.err(`insert into public.customers (tenant_id, name, custom) select app.tenant_id(), 'X', '{"region":"North","ghost":1}'`)).toMatch(/unknown or inactive custom field "ghost"/);
      expect(await c.err(`insert into public.customers (tenant_id, name, custom) select app.tenant_id(), 'X', jsonb_build_object('region','North','note',repeat('a',201))`)).toMatch(/up to 200/);
      await c.q(`insert into public.customers (tenant_id, name, custom) select app.tenant_id(), 'Fine Co', '{"region":"South","since":"2026-01-31","score":7.5,"vip":true,"note":"ok"}'`);
      await c.q("select public.save_custom_field('customer','channel','Channel','text',null,true)"); // required later: existing rows stay valid
      await c.q("update public.customers set phone='123' where name='Fine Co'");
    });
  });

  test("deactivating a field hides it from new data but keeps history; reactivating works; other companies are separate", async () => {
    await as("ownerA", async (c) => {
      const id = (await c.q<Row>("select public.save_custom_field('supplier','grade','Grade','select',array['A','B'],false) id"))[0]!.id;
      await c.q(`insert into public.suppliers (tenant_id, name, custom) select app.tenant_id(), 'Graded', '{"grade":"A"}'`);
      await c.q("select public.set_custom_field_active($1,false)", [id]);
      expect(await c.err(`insert into public.suppliers (tenant_id, name, custom) select app.tenant_id(), 'Late', '{"grade":"B"}'`)).toMatch(/unknown or inactive/);
      await c.q("update public.suppliers set phone='9' where name='Graded'");
      expect((await c.q<Row>("select custom->>'grade' g from public.suppliers where name='Graded'"))[0]!.g).toBe("A");
      await c.q("select public.set_custom_field_active($1,true)", [id]);
      await c.q(`insert into public.suppliers (tenant_id, name, custom) select app.tenant_id(), 'Now ok', '{"grade":"B"}'`);
    });
    await as("ownerB", async (c) => {
      expect(await c.q("select 1 from public.custom_field_defs")).toHaveLength(0);
      expect(await c.err(`insert into public.suppliers (tenant_id, name, custom) select app.tenant_id(), 'B Co', '{"grade":"A"}'`)).toMatch(/unknown or inactive/);
    });
  });

  test("order fields: editable only while draft; a required field must be filled before confirmation", async () => {
    await as("ownerA", async (c) => {
      await c.q("update public.tenants set credit_check=false where id=app.tenant_id()");
      await c.q("select public.save_custom_field('sales_order','po_ref','Customer PO','text',null,true)");
      const so = (await c.q<Row>("select public.create_sales_order($1,$2,$3) id", [CUST["Kiran Stores"], WH.A, JSON.stringify([{ item_id: ITEM["SVC-1"], qty: 1 }])]))[0]!.id;
      expect(await c.err("select * from public.confirm_sales_order($1)", [so])).toMatch(/Customer PO is required before an order can be confirmed/);
      await who(c, "salesA");
      expect(await c.err("select public.set_order_custom($1,$2)", [so, JSON.stringify({ po_ref: 5 })])).toMatch(/must be text/);
      await c.q("select public.set_order_custom($1,$2)", [so, JSON.stringify({ po_ref: "PO-7731" })]);
      await c.q("select * from public.confirm_sales_order($1)", [so]);
      expect(await c.err("select public.set_order_custom($1,$2)", [so, JSON.stringify({ po_ref: "changed" })])).toMatch(/only a draft/);
      await who(c, "viewerA");
      expect(await c.err("select public.set_order_custom($1,'{}')", [so])).toMatch(/role not permitted/);
    });
  });
});

describe("document templates", () => {
  test("owner-only; plain text; placeholders must be on the whitelist; versions are append-only and effective-dated", async () => {
    await as("managerA", async (c) => expect(await c.err("select public.save_document_template('invoice',current_date,'h','f',true,true,true)")).toMatch(/role not permitted/));
    await as("ownerA", async (c) => {
      expect(await c.err("select public.save_document_template('invoice',current_date,'<b>Hi</b>','',true,true,true)")).toMatch(/plain text/);
      expect(await c.err("select public.save_document_template('invoice',current_date,'Dear {{customer.secret}}','',true,true,true)")).toMatch(/unknown placeholder \{\{customer.secret\}\}/);
      expect(await c.err("select public.save_document_template('invoice',current_date,'{{company.name','',true,true,true)")).toMatch(/unclosed/);
      expect(await c.err("select public.save_document_template('receipt',current_date,'','',true,true,true)")).toMatch(/check|violates/);
      expect(await c.err("select public.save_document_template('invoice',current_date,repeat('x',601),'',true,true,true)")).toMatch(/check|violates/);
      const v1 = (await c.q<Row>("select public.save_document_template('invoice',current_date - 10,'{{company.name}} TAX INVOICE','Pay within 15 days. {{company.bank}}',true,true,true) v"))[0]!.v;
      const v2 = (await c.q<Row>("select public.save_document_template('invoice',current_date + 10,'{{ company.name }} — INVOICE v2','Thank you',false,true,true) v"))[0]!.v;
      expect([v1, v2]).toEqual([1, 2]);
      expect((await c.q<Row>("select (public.template_for('invoice', current_date)).version v"))[0]!.v).toBe(1);
      expect((await c.q<Row>("select (public.template_for('invoice', current_date + 20)).version v"))[0]!.v).toBe(2);
      expect((await c.q<Row>("select (public.template_for('invoice', current_date - 100)).version v"))[0]!.v).toBeNull();
      expect(await c.err("update public.document_template_versions set footer_text='x'")).toMatch(/permission denied|append-only/);
    });
    await as("ownerB", async (c) => expect(await c.q("select 1 from public.document_template_versions")).toHaveLength(0));
  });
});
