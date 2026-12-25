import type { Metadata } from "next";
import { requireCtx, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Empty, Field, Flash, Money, PageHeader, Table, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { CustomFieldInputs, CustomValues } from "@/components/ui/CustomFields";
import { loadDefs } from "@/lib/customfields";
import { Pager, PAGE, pageOf, rangeOf, SavedViews } from "@/components/ui/more";
import Link from "next/link";
import { saveCustomer, setActive } from "../actions";

export const metadata: Metadata = { title: "Customers" };

export default async function Customers({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; q?: string; page?: string }> }) {
  const q = await searchParams; const ctx = await requireCtx(); const sb = await createClient(); const defs = await loadDefs(sb, "customer", true); const n = pageOf(q.page), term = (q.q ?? "").replace(/[%_,()*\\]/g, "").trim();
  let query = sb.from("customers").select("*").order("name");
  if (term) query = query.or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  const { data: found } = await query.range(...rangeOf(n)); const data = found?.slice(0, PAGE);
  const edit = can(ctx.role, "owner", "manager", "sales");
  return (
    <>
      <PageHeader title="Customers" />
      <Flash ok={q.ok} error={q.error} />
      <form className="mb-4 flex gap-2" role="search"><input className="input max-w-xs" name="q" defaultValue={q.q} placeholder="Search customers" aria-label="Search customers" /><button className="btn">Search</button></form>
      <SavedViews page="/app/customers" query={{ q: q.q }} />
      {data?.length ? (
        <Table head={["Name", "Contact", "GSTIN", "Credit limit", "Status", ...(defs.length ? ["Details"] : []), ""]} numeric={[3]}>
          {data.map((c: any) => (
            <tr key={c.id}><td className="td font-medium"><Link className="text-brand underline" href={`/app/customers/${c.id}`}>{c.name}</Link></td><td className="td">{c.email ?? c.phone ?? "—"}</td><td className="td">{c.gstin ?? "—"}</td>
              <td className="td num">{c.credit_limit_paise == null ? "No limit" : <Money paise={Number(c.credit_limit_paise)} />}</td>
              <td className="td">{c.active ? "Active" : "Retired"}</td>{defs.length > 0 && <td className="td"><CustomValues defs={defs} values={c.custom} /></td>}
              <td className="td">{edit && <form action={setActive}><input type="hidden" name="table" value="customers" /><input type="hidden" name="back" value="/app/customers" /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="active" value={String(!c.active)} /><button className="btn">{c.active ? "Retire" : "Reactivate"}</button></form>}</td></tr>
          ))}
        </Table>
      ) : <Empty title="No customers yet" hint="Add your first customer to start taking orders." />}
      <Pager page={n} more={(found?.length ?? 0) > PAGE} path="/app/customers" params={{ q: q.q }} />
      {edit && (
        <form action={saveCustomer} className="card mt-6 grid gap-4 p-6 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Add customer</h2>
          <Field label="Name" name="name"><TextInput name="name" required /></Field>
          <Field label="Email" name="email"><TextInput name="email" type="email" /></Field>
          <Field label="Phone" name="phone"><TextInput name="phone" inputMode="tel" /></Field>
          <Field label="GSTIN" name="gstin"><TextInput name="gstin" maxLength={15} /></Field>
          <Field label="Credit limit (₹)" name="credit_limit" hint="Leave empty for no limit."><TextInput name="credit_limit" inputMode="decimal" placeholder="50000.00" /></Field>
          <CustomFieldInputs defs={defs.filter((d) => d.active)} />
          <div className="sm:col-span-2"><SubmitButton>Save customer</SubmitButton></div>
        </form>
      )}
    </>
  );
}
