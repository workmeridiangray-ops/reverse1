import type { Metadata } from "next";
import { requireCtx, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Empty, Field, Flash, Money, PageHeader, Table, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { CustomFieldInputs, CustomValues } from "@/components/ui/CustomFields";
import { loadDefs } from "@/lib/customfields";
import { Pager, PAGE, pageOf, rangeOf, SavedViews } from "@/components/ui/more";
import Link from "next/link";
import { saveItem, setActive } from "../actions";

export const metadata: Metadata = { title: "Items" };

export default async function Items({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; q?: string; page?: string }> }) {
  const q = await searchParams; const ctx = await requireCtx(); const sb = await createClient(); const defs = await loadDefs(sb, "item", true); const n = pageOf(q.page), term = (q.q ?? "").replace(/[%_,()*\\]/g, "").trim();
  let query = sb.from("items").select("*, tax_codes(code)").order("sku");
  if (term) query = query.or(`name.ilike.%${term}%,sku.ilike.%${term}%,barcode.ilike.%${term}%`);
  const [{ data: found }, { data: taxes }] = await Promise.all([
    query.range(...rangeOf(n)),
    sb.from("tax_codes").select("id,code,rate_bp").eq("active", true).order("rate_bp"),
  ]);
  const data = found?.slice(0, PAGE);
  const edit = can(ctx.role, "owner", "manager", "sales");
  const showCost = can(ctx.role, "owner", "manager", "accountant");
  return (
    <>
      <PageHeader title="Items and services" />
      <Flash ok={q.ok} error={q.error} />
      <form className="mb-4 flex gap-2" role="search"><input className="input max-w-xs" name="q" defaultValue={q.q} placeholder="Search items" aria-label="Search items" /><button className="btn">Search</button></form>
      <SavedViews page="/app/items" query={{ q: q.q }} />
      {data?.length ? (
        <Table head={["SKU", "Name", "Type", "Tracking", "Barcode", "Unit", "Sale price", ...(showCost ? ["Cost"] : []), "Tax", "Status", ...(defs.length ? ["Details"] : []), ""]} numeric={[6, ...(showCost ? [7] : [])]}>
          {data.map((i: any) => (
            <tr key={i.id}><td className="td font-mono">{i.sku}</td><td className="td font-medium"><Link className="text-brand underline" href={`/app/items/${i.id}`}>{i.name}</Link></td><td className="td">{i.kind}</td><td className="td">{i.tracking === "none" ? "—" : i.tracking}</td><td className="td font-mono text-xs">{i.barcode ?? "—"}</td><td className="td">{i.unit}</td>
              <td className="td num"><Money paise={Number(i.sale_price_paise)} /></td>{showCost && <td className="td num"><Money paise={Number(i.cost_paise)} /></td>}
              <td className="td">{i.tax_codes?.code ?? "—"}</td><td className="td">{i.active ? "Active" : "Retired"}</td>{defs.length > 0 && <td className="td"><CustomValues defs={defs} values={i.custom} /></td>}
              <td className="td">{edit && <form action={setActive}><input type="hidden" name="table" value="items" /><input type="hidden" name="back" value="/app/items" /><input type="hidden" name="id" value={i.id} /><input type="hidden" name="active" value={String(!i.active)} /><button className="btn">{i.active ? "Retire" : "Reactivate"}</button></form>}</td></tr>
          ))}
        </Table>
      ) : <Empty title="No items yet" hint="Add stock items and services you sell." />}
      <Pager page={n} more={(found?.length ?? 0) > PAGE} path="/app/items" params={{ q: q.q }} />
      {edit && (
        <form action={saveItem} className="card mt-6 grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
          <h2 className="font-semibold sm:col-span-full">Add item</h2>
          <Field label="SKU" name="sku" hint="Letters, numbers, . _ -"><TextInput name="sku" required pattern="[A-Za-z0-9._\-]{1,40}" /></Field>
          <Field label="Name" name="name"><TextInput name="name" required /></Field>
          <Field label="Type" name="kind"><select id="kind" name="kind" className="input"><option value="stock">Stock item</option><option value="service">Service</option></select></Field>
          <Field label="Tracking" name="tracking" hint="Batch/serial can't be changed after the first stock movement."><select id="tracking" name="tracking" className="input"><option value="none">None</option><option value="batch">Batch / lot with expiry</option><option value="serial">Serial numbers</option></select></Field>
          <Field label="Barcode" name="barcode" hint="Optional. Printable characters, unique in your company."><TextInput name="barcode" maxLength={40} /></Field>
          <Field label="Unit" name="unit"><TextInput name="unit" defaultValue="nos" /></Field>
          <Field label="Sale price (₹)" name="price"><TextInput name="price" inputMode="decimal" placeholder="1000.00" /></Field>
          <Field label="Cost (₹)" name="cost"><TextInput name="cost" inputMode="decimal" placeholder="600.00" /></Field>
          <Field label="Tax" name="tax_code_id"><select id="tax_code_id" name="tax_code_id" className="input"><option value="">None</option>{(taxes ?? []).map((t: any) => <option key={t.id} value={t.id}>{t.code} ({t.rate_bp / 100}%)</option>)}</select></Field>
          <Field label="Reorder level" name="reorder"><TextInput name="reorder" inputMode="decimal" defaultValue="0" /></Field>
          <CustomFieldInputs defs={defs.filter((d) => d.active)} />
          <div className="sm:col-span-full"><SubmitButton>Save item</SubmitButton></div>
        </form>
      )}
    </>
  );
}
