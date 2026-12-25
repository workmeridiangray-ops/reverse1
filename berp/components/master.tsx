import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requireCtx, can, type Role } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { loadDefs } from "@/lib/customfields";
import { CustomFieldInputs } from "@/components/ui/CustomFields";
import { Field, Flash, LinkBtn, Money, PageHeader, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Attachments } from "@/components/ui/more";
import { addUnit, removeUnit, revalueItem, updateMaster } from "@/app/app/ops-actions";

type P = { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> };
const rupees = (p: unknown) => (p == null ? "" : (Number(p) / 100).toFixed(2));
/** Edit screen for one customer, supplier or item. */
export async function MasterPage({ table, entity, editors, params, searchParams }: P & { table: "customers" | "suppliers" | "items"; entity: "customer" | "supplier" | "item"; editors: Role[] }) {
  const { id } = await params, q = await searchParams, ctx = await requireCtx(), sb = await createClient();
  const { data: r } = await sb.from(table).select("*").eq("id", id).maybeSingle(); if (!r) notFound();
  const defs = await loadDefs(sb, entity), edit = can(ctx.role, ...editors), item = table === "items";
  const [{ data: taxes }, { data: units }, { count: moved }] = item ? await Promise.all([sb.from("tax_codes").select("id,code").eq("active", true).order("rate_bp"), sb.from("item_units").select("*").eq("item_id", id).order("unit"), sb.from("stock_movements").select("id", { count: "exact", head: true }).eq("item_id", id)]) : [{ data: [] }, { data: [] }, { count: 0 }] as any;
  const text = (label: string, name: string, value: unknown, p: object = {}): ReactNode => <Field label={label} name={name}><TextInput name={name} defaultValue={value == null ? "" : String(value)} {...p} /></Field>;
  return (
    <><PageHeader title={item ? `${r.sku} · ${r.name}` : r.name} sub={r.active ? undefined : "Retired"} actions={<LinkBtn href={`/app/${table}`}>All {table}</LinkBtn>} /><Flash ok={q.ok} error={q.error} />
      <form action={updateMaster} className="card grid gap-4 p-6 sm:grid-cols-2"><fieldset disabled={!edit} className="contents"><input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={id} />
        {item && text("SKU", "sku", r.sku, { required: true })}{text("Name", "name", r.name, { required: true })}
        {!item && <>{text("Email", "email", r.email, { type: "email" })}{text("Phone", "phone", r.phone)}{text("GSTIN", "gstin", r.gstin, { maxLength: 15 })}</>}
        {table === "customers" && <>{text("Credit limit (₹, empty for none)", "credit_limit", rupees(r.credit_limit_paise), { inputMode: "decimal" })}{text("Payment terms (days)", "terms", r.payment_terms_days, { inputMode: "numeric", required: true })}</>}
        {item && <>{text("Unit", "unit", r.unit)}{text("Sale price (₹)", "price", rupees(r.sale_price_paise), { inputMode: "decimal" })}{text("Reorder level", "reorder", Number(r.reorder_level), { inputMode: "decimal" })}{text("Barcode", "barcode", r.barcode, { maxLength: 40 })}
          <Field label="Tax" name="tax_code_id"><select id="tax_code_id" name="tax_code_id" defaultValue={r.tax_code_id ?? ""} className="input"><option value="">None</option>{(taxes ?? []).map((t: any) => <option key={t.id} value={t.id}>{t.code}</option>)}</select></Field>
          {r.kind === "stock" && !moved && <Field label="Tracking" name="tracking"><select id="tracking" name="tracking" defaultValue={r.tracking} className="input"><option value="none">None</option><option value="batch">Batch / lot with expiry</option><option value="serial">Serial numbers</option></select></Field>}</>}
        <CustomFieldInputs defs={defs} values={r.custom} />{edit && <div className="sm:col-span-2"><SubmitButton>Save changes</SubmitButton></div>}</fieldset></form>
      {item && <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card p-5" aria-label="Other units"><h2 className="font-semibold">Other units</h2><p className="text-sm text-muted">Lets people type “2 box” anywhere a quantity is entered. Stock is always kept in {r.unit}.</p><ul className="my-2 text-sm">{(units ?? []).map((u: any) => <li key={u.id} className="flex items-center gap-2">1 {u.unit} = {Number(u.factor)} {r.unit}{edit && <form action={removeUnit}><input type="hidden" name="id" value={id} /><input type="hidden" name="unit_id" value={u.id} /><button className="text-danger underline" aria-label={`Remove unit ${u.unit}`}>Remove</button></form>}</li>)}</ul>
          {edit && <form action={addUnit} className="flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={id} /><label className="text-sm">Unit<input name="unit" required maxLength={20} className="input mt-1 w-28" placeholder="box" /></label><label className="text-sm">Holds how many {r.unit}<input name="factor" required inputMode="decimal" className="input mt-1 w-32" /></label><SubmitButton variant="plain">Save unit</SubmitButton></form>}</section>
        {r.kind === "stock" && can(ctx.role, "owner", "accountant") && <form action={revalueItem} className="card space-y-2 p-5"><input type="hidden" name="id" value={id} /><h2 className="font-semibold">Revalue stock</h2><p className="text-sm">Current cost <Money paise={Number(r.cost_paise)} />. Changing it posts the difference in stock value to the ledger.</p><label className="block text-sm">New cost (₹)<input name="cost" required inputMode="decimal" className="input mt-1" /></label><label className="block text-sm">Reason for new cost<input name="reason" required minLength={5} className="input mt-1" /></label><SubmitButton variant="plain">Revalue</SubmitButton></form>}</div>}
      <Attachments entity={entity} id={id} back={`/app/${table}/${id}`} canAdd={ctx.role !== "viewer"} /></>
  );
}
