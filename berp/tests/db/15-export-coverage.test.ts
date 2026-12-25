import { beforeAll, expect, test } from "vitest";
import { EXPORT_COLUMNS, EXPORT_ORDER, EXPORT_TABLES, NOT_EXPORTED } from "../../lib/rules/export";
import { as, pool, seed } from "./helpers";
beforeAll(seed);
test("every company table is exported or left out for a stated reason", async () => {
  const { rows } = await pool.query("select table_name t, array_agg(column_name::text) c from information_schema.columns join information_schema.tables using (table_schema, table_name) where table_schema='public' and table_type='BASE TABLE' group by 1"), cols = new Map(rows.map((r: any) => [r.t, r.c as string[]]));
  expect([...cols].filter(([t, c]) => c.includes("tenant_id") && !EXPORT_TABLES.includes(t) && !(t in NOT_EXPORTED)).map(([t]) => t)).toEqual([]);
  for (const t of EXPORT_TABLES) { const need = [...(t === "tenants" ? ["id"] : ["tenant_id"]), ...(EXPORT_ORDER[t] ?? ["id"]), ...(EXPORT_COLUMNS[t]?.split(",") ?? [])]; expect(need.filter((c) => !cols.get(t)?.includes(c)), t).toEqual([]); }
});
test("the owner can read every exported table", async () => {
  await as("ownerA", async (c) => { for (const t of EXPORT_TABLES) await c.q(`select ${EXPORT_COLUMNS[t] ?? "*"} from public.${t} limit 1`); });
});
test("an expense cannot be booked to cost of goods sold", async () => {
  await as("ownerA", async (c) => {
    const id = async (code: string) => (await c.q<any>("select id from public.accounts where code=$1", [code]))[0].id;
    expect(await c.err("select public.record_expense($1,current_date,'Rent',50000,0)", [await id("5000")])).toMatch(/stock movements/);
    expect(await c.err("select public.record_expense($1,current_date,'Rent',50000,0)", [await id("5210")])).toBe("");
  });
});
