import "server-only";
import type { Db } from "../db";
import { UserError } from "../db";
import { audit } from "../audit";
import { type Ctx, actor } from "./ctx";
import * as inv from "./inventory";
import { planPutaway, type PutawayOption } from "@/lib/domain/putaway";

/** Bins stock may be put into: active stock locations with nothing nested inside them, excluding receiving areas. */
const BIN = "l.kind='stock' and l.active and not l.is_receiving and not exists (select 1 from locations ch where ch.parent_id=l.id and ch.active)";
export async function binOptions(c: Db) {
  return (await c.query(`select l.id, l.code, l.name, l.plant_id from locations l where ${BIN} order by l.code`)).rows as { id: string; code: string; name: string; plant_id: string }[];
}
export async function suggest(c: Db, itemId: string, plantId: string, qty: number) {
  const r = (await c.query(`select l.id, l.code, pr.max_qty, coalesce((select sum(qty) from stock_balances b where b.item_id=$1 and b.location_id=l.id),0) held, pr.priority
    from locations l left join putaway_rules pr on pr.location_id=l.id and pr.item_id=$1 where ${BIN} and l.plant_id=$2
      and (pr.id is not null or exists (select 1 from stock_balances b where b.item_id=$1 and b.location_id=l.id)) order by pr.priority nulls last, l.code`, [itemId, plantId])).rows;
  const opts: PutawayOption[] = r.map((o) => ({ locationId: o.id, code: o.code, room: o.max_qty == null ? null : Number(o.max_qty) - Number(o.held) }));
  return planPutaway(qty, opts);
}
export async function worklist(c: Db) {
  const rows = (await c.query(`select b.item_id, b.batch_id, b.location_id, b.qty, i.code item, i.name, i.uom, ba.code batch, ba.status, l.code loc, l.plant_id from stock_balances b join locations l on l.id=b.location_id
    join items i on i.id=b.item_id left join batches ba on ba.id=b.batch_id where l.is_receiving and b.qty > 0 order by i.code, ba.code limit 100`)).rows;
  const out = [];
  for (const r of rows) { const blocked = !!r.status && r.status !== "available"; out.push({ ...r, qty: Number(r.qty), blocked, plan: blocked ? { steps: [], left: 0 } : await suggest(c, r.item_id, r.plant_id, Number(r.qty)) }); }
  return out;
}
export async function putaway(c: Db, x: Ctx, a: { itemId: string; batchId: string | null; from: string; to: string; qty: number; reason: string; key?: string }) {
  if (!(a.qty > 0)) throw new UserError("Quantity must be greater than zero.");
  await c.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [x.companyId + a.itemId]);   // same lock the ledger takes: two people cannot both fill the last space
  const from = (await c.query("select code, plant_id, is_receiving from locations where id=$1", [a.from])).rows[0];
  if (!from?.is_receiving) throw new UserError("Putaway starts from a receiving area. Use a stock transfer for other moves.");
  const to = (await c.query(`select l.id, l.code, l.plant_id, pr.max_qty, coalesce((select sum(qty) from stock_balances b where b.item_id=$2 and b.location_id=l.id),0) held
    from locations l left join putaway_rules pr on pr.location_id=l.id and pr.item_id=$2 where l.id=$1 and ${BIN}`, [a.to, a.itemId])).rows[0];
  if (!to) throw new UserError("Choose an active stock bin. Receiving areas and locations that contain bins cannot take putaway.");
  if (to.plant_id !== from.plant_id) throw new UserError("That bin is in another plant. Use a stock transfer instead.");
  if (a.key && (await c.query("select 1 from stock_movements where company_id=$1 and idempotency_key=$2", [x.companyId, a.key + ":o"])).rowCount) return { duplicate: true as const, to: to.code as string };
  const over = to.max_qty != null && Number(to.held) + a.qty > Number(to.max_qty) + 1e-9;
  if (over && !a.reason.trim()) throw new UserError(`${to.code} has room for ${Math.max(0, Number(to.max_qty) - Number(to.held))} more. Split the quantity, choose another bin, or enter a reason.`, "review");
  const note = "Putaway" + (a.reason.trim() ? ": " + a.reason.trim() : "");
  await inv.post(c, x, { itemId: a.itemId, batchId: a.batchId, locationId: a.from, qty: -a.qty, kind: "transfer_out", note, key: a.key && a.key + ":o" });
  await inv.post(c, x, { itemId: a.itemId, batchId: a.batchId, locationId: a.to, qty: a.qty, kind: "transfer_in", note, key: a.key && a.key + ":i" });
  if (over) await audit(c, actor(x), "putaway.over_capacity", "location", to.id, { itemId: a.itemId, qty: a.qty, max: Number(to.max_qty), held: Number(to.held) }, a.reason);
  return { duplicate: false as const, to: to.code as string };
}
export async function saveRule(c: Db, x: Ctx, a: { itemId: string; locationId: string; priority: number; maxQty: number | null }) {
  if (!Number.isInteger(a.priority) || a.priority < 1) throw new UserError("Priority must be a whole number, 1 or more (1 is filled first).");
  if (a.maxQty !== null && !(a.maxQty > 0)) throw new UserError("The most a bin holds must be greater than zero, or blank for no limit.");
  if (!(await c.query(`select 1 from locations l where l.id=$1 and ${BIN}`, [a.locationId])).rowCount) throw new UserError("Choose an active stock bin that is not a receiving area.");
  await c.query("insert into putaway_rules(company_id,item_id,location_id,priority,max_qty) values ($1,$2,$3,$4,$5) on conflict (item_id,location_id) do update set priority=excluded.priority, max_qty=excluded.max_qty", [x.companyId, a.itemId, a.locationId, a.priority, a.maxQty]);
  await audit(c, actor(x), "putaway.rule", "item", a.itemId, { location: a.locationId, priority: a.priority, max: a.maxQty });
}
export async function removeRule(c: Db, x: Ctx, id: string) {
  const r = await c.query("delete from putaway_rules where id=$1 returning item_id, location_id", [id]); if (!r.rowCount) throw new UserError("That rule no longer exists.", "notfound");
  await audit(c, actor(x), "putaway.rule_removed", "item", r.rows[0].item_id, { location: r.rows[0].location_id });
}
/** A location that still holds stock, or has open bins inside it, cannot be closed. */
export async function updateLocation(c: Db, x: Ctx, a: { id: string; parentId: string | null; isReceiving: boolean; active: boolean }) {
  const l = (await c.query("select * from locations where id=$1 for update", [a.id])).rows[0]; if (!l) throw new UserError("Location not found.", "notfound");
  if (a.isReceiving && l.kind !== "stock") throw new UserError("Only a stock location can be a receiving area.");
  if (!a.active && (await c.query("select 1 from stock_balances where location_id=$1 limit 1", [a.id])).rowCount) throw new UserError("Move the stock out of this location before closing it.", "conflict");
  if (!a.active && (await c.query("select 1 from locations where parent_id=$1 and active limit 1", [a.id])).rowCount) throw new UserError("Close the bins inside this location first.", "conflict");
  await c.query("update locations set parent_id=$2, is_receiving=$3, active=$4 where id=$1", [a.id, a.parentId, a.isReceiving, a.active]);
  await audit(c, actor(x), "location.update", "location", a.id, { parent: a.parentId, receiving: a.isReceiving, active: a.active });
}
