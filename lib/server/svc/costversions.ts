import "server-only";
import type { Db } from "../db";
import { UserError } from "../db";
import { audit } from "../audit";
import { can } from "../perms";
import { type Ctx, actor } from "./ctx";
import { loadBoms } from "./engineering";
import { periodStatus } from "./costing";
import { avgCost } from "./inventory";
import { rollUpStandards, type StdItem, type StdOp } from "@/lib/domain/stdcost";
import { iso } from "@/lib/domain/dates";

const guard = (x: Ctx) => { if (!can(x.role, "cost.adjust")) throw new UserError("You are not allowed to change standard costs.", "denied"); };
async function draft(c: Db, id: string) {
  const v = (await c.query("select * from cost_versions where id=$1 for update", [id])).rows[0];
  if (!v) throw new UserError("Cost version not found.", "notfound");
  if (v.status !== "draft") throw new UserError(`This version is ${v.status}; only a draft can be changed.`, "conflict");
  return v;
}
/** Recalculate every line from today's BOMs, routings and rates, keeping costs entered by hand. */
async function recompute(c: Db, x: Ctx, v: { id: string; buy_basis: "standard" | "average" }) {
  const manual = new Map<string, number>((await c.query("select item_id, material_paise from cost_version_lines where version_id=$1 and source='manual'", [v.id])).rows.map((r) => [r.item_id, Number(r.material_paise)]));
  const rows = (await c.query("select id, kind, lot_size, std_cost_paise, active from items order by code")).rows; const boms = await loadBoms(c, iso(new Date()));
  const ops = new Map<string, StdOp[]>();
  for (const o of (await c.query(`select r.item_id, o.setup_min, o.run_min_per_unit, w.cost_rate_per_hour_paise rate, w.overhead_pct oh from routings r join routing_ops o on o.routing_id=r.id join work_centres w on w.id=o.work_centre_id where r.status='released'`)).rows)
    ops.set(o.item_id, [...(ops.get(o.item_id) ?? []), { setupMin: Number(o.setup_min), runMinPerUnit: Number(o.run_min_per_unit), rateHourPaise: Number(o.rate), overheadPct: Number(o.oh) }]);
  // Inactive items are costed too, because a live BOM may still use one, but only active items get a line in the version.
  const items: StdItem[] = []; const averaged = new Set<string>();
  for (const r of rows) {
    const it: StdItem = { id: r.id, lotSize: Number(r.lot_size), currentPaise: Number(r.std_cost_paise), manual: manual.get(r.id) };
    if (v.buy_basis === "average" && r.kind === "buy") { it.bought = await avgCost(c, r.id); averaged.add(r.id); }
    items.push(it);
  }
  const buy = new Set(rows.filter((r) => r.kind === "buy").map((r) => r.id));
  const std = rollUpStandards(items, (i) => (buy.has(i) ? undefined : boms.get(i)), (i) => (buy.has(i) ? undefined : ops.get(i)));
  await c.query("delete from cost_version_lines where version_id=$1", [v.id]);
  const active = new Set(rows.filter((r) => r.active).map((r) => r.id)); const listed = items.filter((i) => active.has(i.id));
  for (const i of listed) { const s = std.get(i.id)!;
    await c.query("insert into cost_version_lines(company_id,version_id,item_id,material_paise,labour_paise,overhead_paise,previous_paise,source) values ($1,$2,$3,$4,$5,$6,$7,$8)", [x.companyId, v.id, i.id, s.material, s.labour, s.overhead, i.currentPaise, s.source === "bought" ? (averaged.has(i.id) ? "average" : "standard") : s.source]); }
  return listed.length;
}
export async function createVersion(c: Db, x: Ctx, name: string, buyBasis: "standard" | "average") {
  guard(x); if (!name.trim()) throw new UserError("Name this cost version, for example “FY 2027 standards”.");
  if (!["standard", "average"].includes(buyBasis)) throw new UserError("Choose where bought-item costs come from.");
  const number = (await c.query("select next_number($1,'cv','CV') n", [x.companyId])).rows[0].n as string;
  const v = (await c.query("insert into cost_versions(company_id,number,name,buy_basis,created_by) values ($1,$2,$3,$4,$5) returning *", [x.companyId, number, name.trim(), buyBasis, x.userId])).rows[0];
  if (!(await recompute(c, x, v))) throw new UserError("Add items before creating a cost version.");
  await audit(c, actor(x), "cost_version.create", "cost_version", v.id, { number, buyBasis }); return { id: v.id as string, number };
}
export async function recalcVersion(c: Db, x: Ctx, id: string) { guard(x); const n = await recompute(c, x, await draft(c, id)); await audit(c, actor(x), "cost_version.recalculate", "cost_version", id, { items: n }); return n; }
/** Set one item's cost by hand (null returns it to the calculated value); every parent is recalculated. */
export async function setManual(c: Db, x: Ctx, id: string, itemId: string, paise: number | null) {
  guard(x); const v = await draft(c, id); if (paise !== null && (!Number.isInteger(paise) || paise < 0)) throw new UserError("Enter a cost of zero or more.");
  const r = await c.query("update cost_version_lines set source=$3, material_paise=coalesce($4,material_paise), labour_paise=0, overhead_paise=0 where version_id=$1 and item_id=$2 returning id", [id, itemId, paise === null ? "standard" : "manual", paise]);
  if (!r.rowCount) throw new UserError("That item is not in this version. Recalculate to include new items.", "notfound");
  await recompute(c, x, v); await audit(c, actor(x), "cost_version.manual_cost", "item", itemId, { version: v.number, paise });
}
export async function discardVersion(c: Db, x: Ctx, id: string) { guard(x); const v = await draft(c, id); await c.query("update cost_versions set status='discarded' where id=$1", [id]); await audit(c, actor(x), "cost_version.discard", "cost_version", id, { number: v.number }); }
/** What activating would do to the value of made stock, which is carried at standard. Bought stock is carried at average and does not move. */
export async function revaluation(c: Db, id: string) {
  const r = (await c.query(`select i.code, sum(b.qty) qty, i.std_cost_paise old, l.total_paise new from cost_version_lines l join items i on i.id=l.item_id join stock_balances b on b.item_id=i.id join locations lo on lo.id=b.location_id and lo.kind='stock'
    where l.version_id=$1 and i.kind<>'buy' and l.total_paise<>i.std_cost_paise group by i.code, i.std_cost_paise, l.total_paise order by i.code`, [id])).rows.map((q) => ({ code: q.code as string, qty: Number(q.qty), old: Number(q.old), new: Number(q.new), change: Math.round(Number(q.qty) * (Number(q.new) - Number(q.old))) }));
  return { lines: r, total: r.reduce((s, q) => s + q.change, 0) };
}
export async function activateVersion(c: Db, x: Ctx, id: string, reason: string) {
  guard(x); if (!reason.trim()) throw new UserError("Enter a reason for changing the standard costs.");
  await c.query("select pg_advisory_xact_lock(hashtextextended($1,2))", [x.companyId]); const v = await draft(c, id);
  const period = iso(new Date()).slice(0, 7); if ((await periodStatus(c, period)) === "closed") throw new UserError(`Period ${period} is closed. Activate the new costs in the next open period.`, "closed");
  const zero = (await c.query("select i.code from cost_version_lines l join items i on i.id=l.item_id where l.version_id=$1 and l.total_paise=0 and l.previous_paise>0 order by i.code limit 5", [id])).rows;
  if (zero.length) throw new UserError(`These items would drop to a zero cost: ${zero.map((z) => z.code).join(", ")}. Set their cost first.`, "review");
  const stale = (await c.query("select i.code from cost_version_lines l join items i on i.id=l.item_id where l.version_id=$1 and i.std_cost_paise<>l.previous_paise order by i.code limit 5", [id])).rows;
  if (stale.length) throw new UserError(`Costs changed since this draft was calculated (${stale.map((z) => z.code).join(", ")}). Recalculate and review it again.`, "conflict");
  const rv = await revaluation(c, id);
  await c.query("update cost_versions set status='superseded', superseded_at=now() where status='active'");
  await c.query("update items i set std_cost_paise=l.total_paise, version=i.version+1 from cost_version_lines l where l.version_id=$1 and l.item_id=i.id and i.std_cost_paise<>l.total_paise", [id]);
  await c.query("update cost_versions set status='active', activated_by=$2, activated_at=now(), activation_reason=$3, revaluation_paise=$4 where id=$1", [id, x.userId, reason.trim(), rv.total]);
  await audit(c, actor(x), "cost_version.activate", "cost_version", id, { number: v.number, revaluationPaise: rv.total }, reason); return { number: v.number as string, revaluation: rv.total };
}
/** Once a version sets an item's standard, the item form may no longer change it on its own. */
export async function assertStdEditable(c: Db, itemId: string, paise: number) {
  const r = (await c.query("select i.std_cost_paise, v.number from items i join cost_version_lines l on l.item_id=i.id join cost_versions v on v.id=l.version_id and v.status='active' where i.id=$1", [itemId])).rows[0];
  if (r && Number(r.std_cost_paise) !== paise) throw new UserError(`The standard cost comes from cost version ${r.number}. Change it with a new version under Costing → Standard costs.`, "managed");
}
