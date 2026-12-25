import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCtx, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Flash, Money, PageHeader, Status, Table } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { addBranch, addMember, addWarehouse, choosePlan, saveWorkspaceSettings, toggleMember } from "../actions";
import { saveCompanyDetails, saveCustomField, saveTemplate, toggleCustomField } from "../actions2";
import { createApiKey, createDelegation, createWebhook, deactivateRule, revokeDelegation, retryDelivery, revokeApiKey, saveApprovalRule, startCheckout, toggleWebhook } from "../actions2";

import { changeRole, inviteMember, revokeInvite } from "../shared-actions";
import { closeWorkspace, grantSupport, keepWorkspace, revokeSupport } from "../ops-actions";
import { cancelSubscription } from "../actions2";
export const metadata: Metadata = { title: "Settings" };
const ROLES = ["owner", "manager", "sales", "purchasing", "warehouse", "accountant", "viewer"];

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; newkey?: string; newsecret?: string; invited?: string; invitelink?: string }> }) {
  const q = await searchParams; const ctx = await requireCtx();
  if (!can(ctx.role, "owner", "manager")) redirect("/app");
  const sb = await createClient(); const owner = ctx.role === "owner";
  const [{ data: cfDefs }, { data: tplVersions }] = await Promise.all([
    sb.from("custom_field_defs").select("*").order("entity").order("created_at"),
    sb.from("document_template_versions").select("doc_type,version,effective_from,header_text,footer_text,show_gstin,show_bank,show_tax_breakup").order("version", { ascending: false }),
  ]);
  const [{ data: team }, { data: plans }, { data: br }, { data: wh }, { data: audit }, { data: t }, { data: keys }, { data: rules }, { data: hooks }, { data: deliveries }, { data: delegs }] = await Promise.all([
    sb.rpc("team"), sb.from("plans").select("*").eq("active", true).neq("code", "trial").order("price_monthly_paise"),
    sb.from("branches").select("*").order("code"), sb.from("warehouses").select("*, branches(code)").order("code"),
    sb.from("audit_log").select("at,action,table_name,changed_fields").order("at", { ascending: false }).limit(15),
    sb.from("tenants").select("*").eq("id", ctx.tenant.id).single(),
    owner ? sb.from("api_keys").select("id,name,prefix,created_at,revoked_at,last_used_at").order("created_at", { ascending: false }) : Promise.resolve({ data: [] as any[] }),
    sb.from("approval_rules").select("*").eq("active", true).order("subject").order("min_amount_paise"),
    owner ? sb.from("webhook_endpoints").select("id,url,events,active,created_at").order("created_at", { ascending: false }) : Promise.resolve({ data: [] as any[] }),
    sb.from("webhook_deliveries").select("id,event_type,status,attempts,last_status,last_error,created_at,webhook_endpoints!inner(url)").order("created_at", { ascending: false }).limit(15),
    sb.from("approval_delegations").select("id,from_user,to_user,starts_on,ends_on,active").eq("active", true).order("ends_on"),
  ]);
  const [{ data: invs }, { data: grants }, { data: bill }] = owner ? await Promise.all([sb.from("invitations").select("id,email,role,expires_at").eq("tenant_id", ctx.tenant.id).is("accepted_at", null).is("revoked_at", null).order("created_at"), sb.from("support_grants").select("id,reason,expires_at").is("revoked_at", null).gt("expires_at", new Date().toISOString()), sb.from("subscription_events").select("created_at,kind,plan_code,provider_ref,note").eq("tenant_id", ctx.tenant.id).order("created_at", { ascending: false }).limit(12)]) : [{ data: [] as any[] }, { data: [] as any[] }, { data: [] as any[] }];
  const nameOf = (id: string) => ((team as any[]) ?? []).find((m) => m.user_id === id)?.email ?? id.slice(0, 8);
  return (
    <>
      <PageHeader title="Settings" sub={`${ctx.tenant.name} · plan ${ctx.tenant.plan_code} · ${ctx.tenant.status}`} />
      <Flash ok={q.ok} error={q.error} />
      <h2 className="mb-2 font-semibold">Team</h2>
      <Table head={["Email", "Name", "Role", "Status", ""]}>
        {((team as any[]) ?? []).map((m) => <tr key={m.user_id}><td className="td">{m.email}</td><td className="td">{m.full_name || "—"}</td><td className="td">{owner && m.user_id !== ctx.userId ? <form action={changeRole} className="flex gap-1"><input type="hidden" name="user" value={m.user_id} /><select name="role" defaultValue={m.role} aria-label={`Role of ${m.email}`} className="input w-32">{ROLES.map((r) => <option key={r}>{r}</option>)}</select><button className="btn">Change</button></form> : m.role}</td><td className="td">{m.active ? "Active" : "Deactivated"}</td>
          <td className="td">{owner && m.user_id !== ctx.userId && <form action={toggleMember}><input type="hidden" name="user" value={m.user_id} /><input type="hidden" name="active" value={String(!m.active)} /><button className="btn">{m.active ? "Deactivate" : "Reactivate"}</button></form>}</td></tr>)}
      </Table>
      {owner && <>
        {q.invited && <Flash ok={`Invitation emailed to ${q.invited}.`} />}
        {q.invitelink && <div role="status" className="mt-3 rounded-md border border-warn bg-warn-bg p-4 text-warn"><p className="font-semibold">Send this link to the person you invited. It works once, for 7 days, and is shown only now.</p><code className="mt-1 block break-all text-ink">{q.invitelink}</code></div>}
        <form action={inviteMember} className="card mt-3 flex flex-wrap items-end gap-3 p-4"><h3 className="w-full font-semibold">Invite someone new</h3><label className="text-sm">Email to invite<input name="email" type="email" required className="input mt-1" /></label><label className="text-sm">Their role<select name="role" defaultValue="sales" className="input mt-1">{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label><SubmitButton>Send invitation</SubmitButton></form>
        {!!invs?.length && <Table head={["Invited", "Role", "Expires", ""]}>{invs.map((i: any) => <tr key={i.id}><td className="td">{i.email}</td><td className="td">{i.role}</td><td className="td">{String(i.expires_at).slice(0, 10)}</td><td className="td"><form action={revokeInvite}><input type="hidden" name="id" value={i.id} /><button className="btn">Withdraw</button></form></td></tr>)}</Table>}
      </>}
      {owner && (
        <form action={addMember} className="card mt-3 flex flex-wrap items-end gap-3 p-4"><label className="text-sm">Email of existing account<input name="email" type="email" required className="input mt-1" /></label>
          <label className="text-sm">Role<select name="role" className="input mt-1">{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label><SubmitButton>Add member</SubmitButton></form>
      )}
      {owner && (
        <section className="mt-8" aria-labelledby="plans"><h2 id="plans" className="mb-2 font-semibold">Plan</h2>
          <div className="grid gap-3 md:grid-cols-3">{(plans ?? []).map((p: any) => (
            <div key={p.code} className="card space-y-2 p-4"><p className="font-semibold">{p.name} {ctx.tenant.plan_code === p.code && ctx.tenant.status === "active" && <Status value="active" />}</p>
              <p className="text-sm"><Money paise={Number(p.price_monthly_paise)} />/month · {p.max_users} users · {p.max_branches} branches · {p.max_warehouses} warehouses</p>
              {ctx.tenant.status === "active" ? (
                <form action={choosePlan}><input type="hidden" name="plan" value={p.code} /><SubmitButton variant="plain">{ctx.tenant.plan_code === p.code ? "Current plan" : "Switch to this plan"}</SubmitButton></form>
              ) : (
                <form action={startCheckout} className="flex gap-2"><input type="hidden" name="plan" value={p.code} />
                  <select name="cycle" aria-label={`Billing cycle for ${p.name}`} className="input w-28"><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select><input name="coupon" placeholder="Coupon" aria-label={`Coupon for ${p.name}`} className="input w-24" /><SubmitButton>Subscribe</SubmitButton></form>)}
            </div>))}</div>
          <p className="mt-2 text-sm text-muted">Downgrades are blocked while usage exceeds the new plan. Payment is taken by the payment provider; your plan activates when it confirms the charge.</p>
          <h3 className="mb-2 mt-4 font-medium">Billing history</h3><Table head={["When", "Event", "Plan", "Reference", "Note"]}>{(bill ?? []).map((e: any, i: number) => <tr key={i}><td className="td">{String(e.created_at).slice(0, 10)}</td><td className="td">{e.kind.replace(/_/g, " ")}</td><td className="td">{e.plan_code ?? ""}</td><td className="td font-mono text-xs">{e.provider_ref ?? ""}</td><td className="td">{e.note ?? ""}</td></tr>)}</Table>
          {t?.provider_subscription_ref && t.status !== "cancelled" && <form action={cancelSubscription} className="mt-3"><SubmitButton variant="danger">Stop renewing at the end of this period</SubmitButton></form>}</section>
      )}
      <h2 className="mb-2 mt-8 font-semibold">Branches and warehouses</h2>
      <Table head={["Code", "Name", "Kind"]}>{[...(br ?? []).map((b: any) => ({ ...b, kind: "Branch" })), ...(wh ?? []).map((w: any) => ({ ...w, kind: `Warehouse @ ${w.branches?.code}` }))].map((r: any) => <tr key={r.id}><td className="td font-mono">{r.code}</td><td className="td">{r.name}</td><td className="td">{r.kind}</td></tr>)}</Table>
      {owner && (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <form action={addBranch} className="card flex flex-wrap items-end gap-2 p-4"><input name="code" required placeholder="Code" aria-label="Branch code" className="input w-28" /><input name="name" required placeholder="Branch name" aria-label="Branch name" className="input flex-1" /><SubmitButton variant="plain">Add branch</SubmitButton></form>
          <form action={addWarehouse} className="card flex flex-wrap items-end gap-2 p-4"><select name="branch" aria-label="Branch" className="input w-32">{(br ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.code}</option>)}</select><input name="code" required placeholder="Code" aria-label="Warehouse code" className="input w-28" /><input name="name" required placeholder="Warehouse name" aria-label="Warehouse name" className="input min-w-40 flex-1" /><SubmitButton variant="plain">Add warehouse</SubmitButton></form>
        </div>
      )}
      {owner && t && (
        <form action={saveWorkspaceSettings} className="card mt-8 grid gap-4 p-6 sm:grid-cols-2"><h2 className="font-semibold sm:col-span-2">Workspace rules</h2>
          <label className="text-sm font-medium">Company name<input name="name" defaultValue={t.name} required className="input mt-1" /></label>
          <label className="text-sm font-medium">Supplier bill tolerance (%)<input name="tolerance" defaultValue={t.bill_tolerance_bp / 100} inputMode="decimal" className="input mt-1" /></label>
          <label className="text-sm font-medium">Item cost<select name="costing" defaultValue={t.costing_method} className="input mt-1"><option value="moving_average">Average of what you paid (updates on each receipt)</option><option value="standard">Fixed cost that you set</option></select></label>
          <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2"><input type="checkbox" name="credit_check" defaultChecked={t.credit_check} className="h-5 w-5" /> Enforce customer credit limits on order confirmation</label>
          <div className="sm:col-span-2"><SubmitButton>Save</SubmitButton></div></form>
      )}
      {owner && (
        <section className="mt-8" aria-labelledby="keys"><h2 id="keys" className="mb-2 font-semibold">API keys (read-only)</h2>
          {q.newkey && <div role="status" className="mb-3 rounded-md border border-warn bg-warn-bg p-4 text-warn"><p className="font-semibold">Copy this key now — it will not be shown again.</p><code className="mt-1 block break-all text-ink">{q.newkey}</code></div>}
          <Table head={["Name", "Prefix", "Created", "Last used", ""]}>{(keys ?? []).map((k: any) => <tr key={k.id}><td className="td">{k.name}</td><td className="td font-mono">{k.prefix}…</td><td className="td">{String(k.created_at).slice(0, 10)}</td><td className="td">{k.last_used_at ? String(k.last_used_at).slice(0, 16).replace("T", " ") : "never"}</td>
            <td className="td">{k.revoked_at ? "Revoked" : <form action={revokeApiKey}><input type="hidden" name="id" value={k.id} /><button className="btn btn-danger">Revoke</button></form>}</td></tr>)}{!keys?.length && <tr><td className="td text-muted" colSpan={5}>No keys.</td></tr>}</Table>
          <form action={createApiKey} className="card mt-3 flex flex-wrap items-end gap-2 p-4"><label className="text-sm">Key name<input name="name" required minLength={2} className="input mt-1" placeholder="BI dashboard" /></label><SubmitButton>Create key</SubmitButton></form></section>
      )}
      <section className="mt-8" aria-labelledby="rules"><h2 id="rules" className="mb-2 font-semibold">Approval rules</h2>
        <p className="mb-2 max-w-prose text-sm text-muted">Orders or purchase requests at or above a threshold must be approved by the role you choose before they can proceed. Changing a rule never re-routes requests that are already open. Owners and managers can act on their own requests only if they hold the required role; nobody approves their own request.</p>
        <Table head={["Applies to", "From amount", "Approval steps", "Effective from", ""]} numeric={[1]}>{(rules ?? []).map((r: any) => <tr key={r.id}><td className="td">{r.subject.replace("_", " ")}</td><td className="td num"><Money paise={Number(r.min_amount_paise)} /></td><td className="td">{r.approver_role}{r.second_approver_role ? ` then ${r.second_approver_role}` : ""}</td><td className="td">{r.effective_from}</td>
          <td className="td">{owner && <form action={deactivateRule}><input type="hidden" name="id" value={r.id} /><button className="btn">Turn off</button></form>}</td></tr>)}{!rules?.length && <tr><td className="td text-muted" colSpan={5}>No rules: nothing needs approval.</td></tr>}</Table>
        {owner && <form action={saveApprovalRule} className="card mt-3 flex flex-wrap items-end gap-2 p-4">
          <label className="text-sm">Applies to<select name="subject" className="input mt-1"><option value="sales_order">Sales order</option><option value="purchase_request">Purchase request</option></select></label>
          <label className="text-sm">From amount (₹, incl. tax for orders)<input name="min" required inputMode="decimal" className="input mt-1" placeholder="100000" /></label>
          <label className="text-sm">Approver<select name="role" className="input mt-1"><option value="manager">Manager</option><option value="owner">Owner</option></select></label>
          <label className="text-sm">Effective from<input name="from" type="date" className="input mt-1" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="then_owner" className="h-5 w-5" /> Then also the owner (two steps; manager approver only)</label><SubmitButton>Add rule</SubmitButton></form>}
      </section>
      <section className="mt-8" aria-labelledby="deleg"><h2 id="deleg" className="mb-2 font-semibold">Approval delegation</h2>
        <p className="mb-2 max-w-prose text-sm text-muted">While you are away, a manager or the owner can lend their approval authority to a team member for up to 90 days. A delegate can never approve a request they raised, one the delegator raised, or both steps of a chain.</p>
        <Table head={["From", "To", "Window", ""]}>{(delegs ?? []).map((d: any) => <tr key={d.id}><td className="td">{nameOf(d.from_user)}</td><td className="td">{nameOf(d.to_user)}</td><td className="td">{d.starts_on} → {d.ends_on}</td>
          <td className="td">{(owner || d.from_user === ctx.userId) && <form action={revokeDelegation}><input type="hidden" name="id" value={d.id} /><button className="btn">End</button></form>}</td></tr>)}{!delegs?.length && <tr><td className="td text-muted" colSpan={4}>No active delegations.</td></tr>}</Table>
        <form action={createDelegation} className="card mt-3 flex flex-wrap items-end gap-2 p-4"><label className="text-sm">Delegate (email)<input name="email" type="email" required className="input mt-1" /></label>
          <label className="text-sm">From<input name="from" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="input mt-1" /></label><label className="text-sm">Until<input name="until" type="date" required className="input mt-1" /></label><SubmitButton>Delegate my approvals</SubmitButton></form>
      </section>
      {owner && (
        <section className="mt-8" aria-labelledby="hooks"><h2 id="hooks" className="mb-2 font-semibold">Webhooks</h2>
          {q.newsecret && <div role="status" className="mb-3 rounded-md border border-warn bg-warn-bg p-4 text-warn"><p className="font-semibold">Signing secret — copy it now, it will not be shown again.</p><code className="mt-1 block break-all text-ink">{q.newsecret}</code>
            <p className="mt-2 text-sm">Each request carries <code>X-BERP-Signature: t=…,v1=…</code>, the hex HMAC-SHA256 of <code>{"{t}.{body}"}</code> with this secret. Reject timestamps older than 5 minutes and de-duplicate on the event <code>id</code>.</p></div>}
          <Table head={["URL", "Events", "Status", ""]}>{(hooks ?? []).map((h: any) => <tr key={h.id}><td className="td break-all">{h.url}</td><td className="td text-xs">{(h.events ?? []).join(", ")}</td><td className="td">{h.active ? "Active" : "Paused"}</td>
            <td className="td"><form action={toggleWebhook}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="active" value={String(!h.active)} /><button className="btn">{h.active ? "Pause" : "Resume"}</button></form></td></tr>)}{!hooks?.length && <tr><td className="td text-muted" colSpan={4}>No endpoints.</td></tr>}</Table>
          <form action={createWebhook} className="card mt-3 space-y-3 p-4"><label className="block text-sm font-medium">Endpoint URL (https only)<input name="url" type="url" required placeholder="https://example.com/berp-hook" className="input mt-1" /></label>
            <fieldset className="grid gap-1 sm:grid-cols-2"><legend className="mb-1 text-sm font-medium">Events</legend>{["sales_order.confirmed", "sales_order.cancelled", "dispatch.created", "invoice.created", "payment.received", "purchase_order.created", "goods.received"].map((e) => <label key={e} className="flex items-center gap-2 text-sm"><input type="checkbox" name="events" value={e} defaultChecked className="h-5 w-5" /> {e}</label>)}</fieldset>
            <SubmitButton>Create webhook</SubmitButton></form>
          <h3 className="mb-2 mt-4 font-medium">Recent deliveries</h3>
          <Table head={["When", "Event", "Endpoint", "Status", "Attempts", "Last result", ""]} numeric={[4]}>{(deliveries ?? []).map((d: any) => <tr key={d.id}><td className="td">{String(d.created_at).slice(0, 19).replace("T", " ")}</td><td className="td">{d.event_type}</td><td className="td break-all text-xs">{d.webhook_endpoints?.url}</td><td className="td">{d.status}</td><td className="td num">{d.attempts}</td><td className="td text-xs">{d.last_status ?? ""} {d.last_error ?? ""}</td>
            <td className="td">{d.status === "dead" && <form action={retryDelivery}><input type="hidden" name="id" value={d.id} /><button className="btn">Retry</button></form>}</td></tr>)}{!deliveries?.length && <tr><td className="td text-muted" colSpan={7}>No deliveries yet.</td></tr>}</Table>
        </section>
      )}
      {owner && t && (
        <section className="mt-8" aria-labelledby="company"><h2 id="company" className="mb-2 font-semibold">Company details on documents</h2>
          <form action={saveCompanyDetails} className="card grid gap-4 p-5 sm:grid-cols-2">
            <label className="text-sm font-medium">Legal name<input name="legal_name" defaultValue={t.legal_name ?? ""} maxLength={150} className="input mt-1" /></label>
            <label className="text-sm font-medium">GSTIN<input name="gstin" defaultValue={t.gstin ?? ""} maxLength={15} className="input mt-1" /></label>
            <label className="text-sm font-medium sm:col-span-2">Address<textarea name="address" defaultValue={t.address ?? ""} maxLength={400} rows={2} className="input mt-1 py-2" /></label>
            <label className="text-sm font-medium">Phone<input name="phone" defaultValue={t.phone ?? ""} className="input mt-1" /></label>
            <label className="text-sm font-medium">Email<input name="email" type="email" defaultValue={t.contact_email ?? ""} className="input mt-1" /></label>
            <label className="text-sm font-medium sm:col-span-2">Bank details (printed on invoices)<textarea name="bank" defaultValue={t.bank_details ?? ""} maxLength={400} rows={2} className="input mt-1 py-2" /></label>
            <div className="sm:col-span-2"><SubmitButton>Save details</SubmitButton></div></form></section>
      )}
      <section className="mt-8" aria-labelledby="cf"><h2 id="cf" className="mb-2 font-semibold">Custom fields</h2>
        <p className="mb-2 max-w-prose text-sm text-muted">Add up to 10 fields per record type. Fields are data only: they never change prices, tax or accounting. Switching a field off hides it from new records and keeps what was already entered. A field that becomes required later does not invalidate existing records.</p>
        <Table head={["Record", "Key", "Label", "Type", "Required", "Status", ""]}>{(cfDefs ?? []).map((d: any) => <tr key={d.id}><td className="td">{d.entity.replace("_", " ")}</td><td className="td font-mono text-xs">{d.key}</td><td className="td">{d.label}</td><td className="td">{d.type}{d.options ? ` (${d.options.join(", ")})` : ""}</td><td className="td">{d.required ? "Yes" : "No"}</td><td className="td">{d.active ? "Active" : "Off"}</td>
          <td className="td">{owner && <form action={toggleCustomField}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="active" value={String(!d.active)} /><button className="btn">{d.active ? "Turn off" : "Turn on"}</button></form>}</td></tr>)}{!cfDefs?.length && <tr><td className="td text-muted" colSpan={7}>No custom fields.</td></tr>}</Table>
        {owner && <form action={saveCustomField} className="card mt-3 grid gap-3 p-4 sm:grid-cols-3">
          <label className="text-sm">Record<select name="entity" className="input mt-1"><option value="customer">Customer</option><option value="supplier">Supplier</option><option value="item">Item</option><option value="sales_order">Sales order</option></select></label>
          <label className="text-sm">Key (a–z, 0–9, _)<input name="key" required pattern="[a-z][a-z0-9_]{0,29}" className="input mt-1" placeholder="region" /></label>
          <label className="text-sm">Label<input name="label" required maxLength={60} className="input mt-1" placeholder="Sales region" /></label>
          <label className="text-sm">Type<select name="type" className="input mt-1"><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option><option value="select">Choice list</option><option value="checkbox">Yes / no</option></select></label>
          <label className="text-sm sm:col-span-2">Choices (for a choice list; one per line or comma-separated)<input name="options" className="input mt-1" placeholder="North, South, East, West" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="required" className="h-5 w-5" /> Required (orders: before confirming)</label>
          <div className="sm:col-span-3"><SubmitButton>Add field</SubmitButton></div></form>}
      </section>
      <section className="mt-8" aria-labelledby="tpl"><h2 id="tpl" className="mb-2 font-semibold">Document templates</h2>
        <p className="mb-2 max-w-prose text-sm text-muted">Header and footer text for printed documents. Plain text only; you may use {"{{company.name}}"}, {"{{company.address}}"}, {"{{company.gstin}}"}, {"{{company.phone}}"}, {"{{company.email}}"}, {"{{company.bank}}"}, {"{{doc.number}}"}, {"{{doc.date}}"}, {"{{doc.total}}"}, {"{{party.name}}"}, {"{{party.gstin}}"}. Every save is a new version that applies from its effective date; older documents keep the wording that was in force when they were issued.</p>
        <div className="grid gap-3 md:grid-cols-2">{[["invoice", "Tax invoice"], ["sales_order", "Sales order"], ["delivery_note", "Delivery note"], ["purchase_order", "Purchase order"]].map(([k, label]) => {
          const cur = (tplVersions ?? []).find((v: any) => v.doc_type === k) as any;
          return (
            <div key={k} className="card p-4"><p className="font-semibold">{label} <span className="text-xs font-normal text-muted">{cur ? `v${cur.version}, from ${cur.effective_from}` : "default layout"}</span></p>
              {owner ? (
                <form action={saveTemplate} className="mt-2 space-y-2"><input type="hidden" name="doc_type" value={k} />
                  <label className="block text-sm">Header text<textarea name="header" rows={2} maxLength={600} defaultValue={cur?.header_text ?? ""} className="input mt-1 py-2" /></label>
                  <label className="block text-sm">Footer / terms<textarea name="footer" rows={3} maxLength={1000} defaultValue={cur?.footer_text ?? ""} className="input mt-1 py-2" /></label>
                  <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="show_gstin" defaultChecked={cur?.show_gstin ?? true} className="h-5 w-5" /> GSTIN</label><label className="flex items-center gap-2"><input type="checkbox" name="show_bank" defaultChecked={cur?.show_bank ?? true} className="h-5 w-5" /> Bank details</label><label className="flex items-center gap-2"><input type="checkbox" name="show_tax" defaultChecked={cur?.show_tax_breakup ?? true} className="h-5 w-5" /> Tax breakup</label></div>
                  <label className="block text-sm">Effective from<input name="from" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input mt-1" /></label>
                  <SubmitButton variant="plain">Save as new version</SubmitButton></form>
              ) : <p className="mt-2 text-sm text-muted">Only the owner can edit templates.</p>}
            </div>); })}</div>
      </section>
      {owner && t && (
        <section className="mt-8 grid gap-4 lg:grid-cols-2" aria-label="Your data and access">
          <div className="card space-y-2 p-5"><h2 className="font-semibold">Support access</h2><p className="text-sm text-muted">Off unless you allow it. Support then sees record counts and error logs, never your customers, prices or documents, and every look is written to your audit trail.</p>
            {grants?.length ? <form action={revokeSupport} className="space-y-2"><p className="text-sm">Allowed until {String(grants[0]!.expires_at).slice(0, 16).replace("T", " ")} UTC: {grants[0]!.reason}</p><SubmitButton variant="danger">End support access</SubmitButton></form> : <form action={grantSupport} className="flex flex-wrap items-end gap-2"><label className="text-sm">What should they look at?<input name="reason" required minLength={5} className="input mt-1" /></label><label className="text-sm">For how long<select name="hours" className="input mt-1"><option value="4">4 hours</option><option value="24">1 day</option><option value="72">3 days</option></select></label><SubmitButton variant="plain">Allow support access</SubmitButton></form>}</div>
          <div className="card space-y-2 p-5"><h2 className="font-semibold">Your data</h2><p className="text-sm text-muted">Download every record you have, one JSON object per line. Attached files are downloaded from their own records.</p><a className="btn" href="/app/export">Export everything</a>
            <h3 className="pt-3 font-semibold">Close this workspace</h3>{t.closing_at ? <form action={keepWorkspace} className="space-y-2"><p className="text-sm text-danger">Closes on {String(t.closing_at).slice(0, 10)}.</p><SubmitButton>Keep the workspace</SubmitButton></form> : <form action={closeWorkspace} className="space-y-2"><p className="text-sm text-muted">It becomes read-only at once and closes in 30 days. You can change your mind until then.{t.provider_subscription_ref && t.status !== "cancelled" && " Closing does not stop your payments: stop the subscription under Plan first."}</p><label className="block text-sm">Type “{t.name}” to confirm<input name="confirm" required autoComplete="off" className="input mt-1" /></label><SubmitButton variant="danger">Close workspace</SubmitButton></form>}</div>
        </section>
      )}
      <h2 className="mb-2 mt-8 font-semibold">Audit trail (latest)</h2>
      <Table head={["When", "Action", "Record type", "Fields changed"]}>{(audit ?? []).map((a: any, i: number) => <tr key={i}><td className="td">{String(a.at).slice(0, 19).replace("T", " ")}</td><td className="td">{a.action}</td><td className="td">{a.table_name}</td><td className="td">{(a.changed_fields ?? []).join(", ") || "—"}</td></tr>)}</Table>
    </>
  );
}
