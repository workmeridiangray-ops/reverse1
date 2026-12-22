import { requireCompany } from "@/lib/server/auth";
import { rd, opts, itemOpts } from "@/lib/server/read";
import { Page, Card, DataTable, A, Badge, Field, Grid, Hidden, Note, fmt } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { putawayAction, savePutawayRuleAction, removePutawayRuleAction } from "../../actions3";
import { binOptions, worklist } from "@/lib/server/svc/putaway";
import { can } from "@/lib/server/perms";
import { randomUUID } from "node:crypto";
export const metadata = { title: "Putaway" };
export const dynamic = "force-dynamic";
export default async function P() {
  const a = await requireCompany("inv.read");
  const d = await rd(a, async (c) => ({ work: await worklist(c), bins: await binOptions(c), items: await itemOpts(c), recv: (await c.query("select code from locations where is_receiving and active order by code")).rows,
    rules: (await c.query("select r.*, i.code item, i.uom, l.code loc, coalesce((select sum(qty) from stock_balances b where b.item_id=r.item_id and b.location_id=r.location_id),0) held from putaway_rules r join items i on i.id=r.item_id join locations l on l.id=r.location_id order by i.code, r.priority, l.code limit 300")).rows }));
  const post = can(a.membership.role, "inv.post"), rules = can(a.membership.role, "master.write");
  return <Page title="Putaway" crumbs={[["Stock & movements", "/app/inventory"], ["Putaway"]]} sub="Goods in a receiving area, with the bin each should go to. Batches in quarantine wait here until inspection passes.">
    {d.recv.length === 0 && <Note tone="warn">No receiving area is set up. In <A href="/app/setup">Plants & work centres</A>, tick “Receiving area” on a stock location, then receive purchase orders into it.</Note>}
    <DataTable caption="Waiting for putaway" rows={d.work} empty="Nothing is waiting for putaway." cols={[{ h: "Item", r: (r) => <><A href={`/app/items/${r.item_id}`}>{r.item}</A><div className="text-xs text-muted">{r.name}</div></> }, { h: "Batch", r: (r) => r.batch ?? "—" }, { h: "In", r: (r) => r.loc }, { h: "Qty", r: (r) => `${fmt(r.qty, 3)} ${r.uom}`, num: true },
      { h: "Suggested bin", r: (r) => r.blocked ? <><Badge s={r.status} /> <span className="text-xs text-muted">inspect first</span></> : r.plan.steps.length ? <>{r.plan.steps.map((s: { code: string; qty: number }) => `${s.code} × ${fmt(s.qty, 3)}`).join(", ")}{r.plan.left > 0 && <div className="text-xs text-warn">{fmt(r.plan.left, 3)} will not fit in the preferred bins</div>}</> : <span className="text-muted">No rule and no existing bin</span> },
      ...(post ? [{ h: "Put away", r: (r: (typeof d.work)[number]) => r.blocked ? null : <ActionForm key={`${r.item_id}-${r.batch_id}-${r.qty}`} action={putawayAction} submit="Put away" small className="flex flex-wrap items-end gap-2"><Hidden name="item" value={r.item_id} /><Hidden name="batch" value={r.batch_id ?? ""} /><Hidden name="from" value={r.location_id} /><Hidden name="key" value={randomUUID()} />
        <select name="to" required aria-label={`Bin for ${r.item}`} defaultValue={r.plan.steps[0]?.locationId ?? ""} className="input !min-h-[36px] w-36"><option value="" disabled>Bin…</option>{d.bins.filter((b) => b.plant_id === r.plant_id).map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}</select>
        <input name="qty" type="number" step="any" required aria-label={`Quantity of ${r.item}`} defaultValue={r.plan.steps[0]?.qty ?? r.qty} className="input !min-h-[36px] w-24" /><input name="reason" aria-label={`Reason if over the bin limit for ${r.item}`} placeholder="Reason if over limit" className="input !min-h-[36px] w-40" /></ActionForm> }] : [])]} />
    <Card title="Putaway rules" className="mt-6"><p className="mb-3 text-sm text-muted">Bins are filled in priority order, lowest number first, up to the most each holds. Without a rule, the bin that already holds the item is suggested.</p>
      <DataTable rows={d.rules} empty="No rules yet." cols={[{ h: "Item", r: (r: any) => r.item }, { h: "Bin", r: (r: any) => r.loc }, { h: "Priority", r: (r: any) => r.priority, num: true }, { h: "Holds now / most", r: (r: any) => `${fmt(r.held, 3)} / ${r.max_qty == null ? "no limit" : fmt(r.max_qty, 3)} ${r.uom}`, num: true }, ...(rules ? [{ h: "", r: (r: any) => <ActionForm action={removePutawayRuleAction} submit="Remove" small secondary><Hidden name="id" value={r.id} /></ActionForm> }] : [])]} />
      {rules && <ActionForm action={savePutawayRuleAction} submit="Save rule" className="mt-4" resetOnOk><Grid cols={4}><Field label="Item" name="item" required options={d.items} /><Field label="Bin" name="loc" required options={opts(d.bins)} /><Field label="Priority" name="priority" type="number" min={1} step="1" defaultValue="10" /><Field label="Most it holds (blank = no limit)" name="max" type="number" step="any" /></Grid></ActionForm>}</Card></Page>;
}
