import type { Db } from "../db";
import type { TCtx } from "../actions";
import { UserError } from "../errors";
import { audit } from "../audit";
import { createPO } from "./procurement";
import { lineAmounts } from "../money";
import { createOrderRaw } from "./sales";

const num = async (db: Db, t: string, k: string) => (await db.query("select next_number($1,$2) n", [t, k])).rows[0].n as string;

// ---------- RFQ and comparison ----------
export async function createRfq(db: Db, ctx: TCtx, i: { branchId: string; requestId?: string; closesOn?: string; supplierIds: string[]; lines: { itemId: string; qty: number }[] }) {
  if (!i.lines.length) throw new UserError("Add at least one line.");
  if (i.supplierIds.length < 2) throw new UserError("Invite at least two suppliers so quotations can be compared.", { suppliers: "Choose 2 or more" });
  const number = await num(db, ctx.tenant.id, "rfq");
  const id = (await db.query("insert into rfqs(tenant_id,number,request_id,branch_id,closes_on,created_by) values ($1,$2,$3,$4,$5,$6) returning id", [ctx.tenant.id, number, i.requestId || null, i.branchId, i.closesOn || null, ctx.user.id])).rows[0].id as string;
  for (const l of i.lines) await db.query("insert into rfq_lines(tenant_id,rfq_id,item_id,qty) values ($1,$2,$3,$4)", [ctx.tenant.id, id, l.itemId, l.qty]);
  for (const s of i.supplierIds) await db.query("insert into rfq_invites(tenant_id,rfq_id,supplier_id) values ($1,$2,$3)", [ctx.tenant.id, id, s]);
  await audit(db, { tenantId: ctx.tenant.id, actorUserId: ctx.user.id, action: "rfq.created", entityType: "rfq", entityId: id, detail: { number } });
  return { id, number };
}
export async function recordRfqQuote(db: Db, ctx: TCtx, rfqId: string, supplierId: string, prices: Record<string, number>, leadDays?: number, note?: string) {
  const r = (await db.query("select * from rfqs where id=$1 for update", [rfqId])).rows[0];
  if (!r || r.status !== "open") throw new UserError("This RFQ is no longer open.");
  if (r.closes_on && r.closes_on < new Date().toISOString().slice(0, 10)) throw new UserError("This RFQ closed on " + r.closes_on + ".");
  const lines = (await db.query("select id from rfq_lines where rfq_id=$1", [rfqId])).rows;
  if (!lines.every((l: any) => prices[l.id] !== undefined)) throw new UserError("Enter a price for every line (a supplier must quote the whole RFQ).");
  await db.query("delete from rfq_quotes where rfq_id=$1 and supplier_id=$2", [rfqId, supplierId]);
  for (const l of lines) await db.query("insert into rfq_quotes(tenant_id,rfq_id,supplier_id,rfq_line_id,unit_cost_paise) values ($1,$2,$3,$4,$5)", [ctx.tenant.id, rfqId, supplierId, l.id, prices[l.id]]);
  await db.query("update rfq_invites set responded_at=now(), lead_time_days=$3, note=$4 where rfq_id=$1 and supplier_id=$2", [rfqId, supplierId, leadDays ?? null, note || null]);
}
export async function comparison(db: Db, tenantId: string, rfqId: string) {
  const lines = (await db.query("select l.id, l.qty, i.sku, i.name from rfq_lines l join items i on i.id=l.item_id and i.tenant_id=l.tenant_id where l.rfq_id=$1 and l.tenant_id=$2 order by i.sku", [rfqId, tenantId])).rows;
  const sups = (await db.query("select s.id, s.name, v.responded_at, v.lead_time_days, v.note from rfq_invites v join suppliers s on s.id=v.supplier_id and s.tenant_id=v.tenant_id where v.rfq_id=$1 and v.tenant_id=$2 order by s.name", [rfqId, tenantId])).rows;
  const q = (await db.query("select * from rfq_quotes where rfq_id=$1 and tenant_id=$2", [rfqId, tenantId])).rows;
  const price = (l: string, s: string) => q.find((x: any) => x.rfq_line_id === l && x.supplier_id === s)?.unit_cost_paise as number | undefined;
  const totals = sups.map((s: any) => ({ id: s.id, total: lines.every((l: any) => price(l.id, s.id) !== undefined) ? lines.reduce((t: number, l: any) => t + Math.round(l.qty * price(l.id, s.id)! / 1000), 0) : null }));
  const best = totals.filter((t) => t.total !== null).sort((a, b) => a.total! - b.total!)[0]?.id ?? null;
  return { lines, sups, price, totals, best };
}
export async function awardRfq(db: Db, ctx: TCtx, rfqId: string, supplierId: string, warehouseId: string, reason: string) {
  const r = (await db.query("select * from rfqs where id=$1 for update", [rfqId])).rows[0]; if (!r || r.status !== "open") throw new UserError("This RFQ is not open.");
  const cmp = await comparison(db, ctx.tenant.id, rfqId); const mine = cmp.totals.find((t) => t.id === supplierId);
  if (!mine || mine.total === null) throw new UserError("That supplier has not quoted every line.");
  if (cmp.best !== supplierId && reason.trim().length < 5) throw new UserError("You chose a supplier that is not the lowest total. Give the reason (quality, lead time…).", { reason: "Required" });
  const rl = [];
  for (const l of cmp.lines) {
    const it = (await db.query("select i.base_unit, coalesce(t.rate_bps,0) rate from items i left join tax_codes t on t.id=i.tax_code_id and t.tenant_id=i.tenant_id where i.id=(select item_id from rfq_lines where id=$1)", [l.id])).rows[0];
    const price = cmp.price(l.id, supplierId)!; const a = lineAmounts(l.qty, price, 0, it.rate);
    rl.push({ itemId: (await db.query("select item_id from rfq_lines where id=$1", [l.id])).rows[0].item_id, itemName: l.name, kind: "goods", qtyBase: l.qty, uomQty: l.qty, uom: it.base_unit, factorMilli: 1000, pricePerUom: price, discountBps: 0, taxBps: it.rate, ...a });
  }
  const po = await createPO(db, ctx, { supplierId, branchId: r.branch_id, warehouseId, requestId: r.request_id ?? undefined, lines: rl as any, notes: `Awarded from ${r.number}${reason ? ": " + reason : ""}` });
  await db.query("update rfqs set status='awarded', awarded_supplier_id=$2, po_id=$3 where id=$1", [rfqId, supplierId, po.id]);
  if (r.request_id) await db.query("update purchase_requests set status='converted' where id=$1 and status='approved'", [r.request_id]);
  await audit(db, { tenantId: ctx.tenant.id, actorUserId: ctx.user.id, action: "rfq.awarded", entityType: "rfq", entityId: rfqId, reason: reason || null, detail: { supplierId, po: po.number } });
  return po;
}

// ---------- enquiries ----------
export async function createEnquiry(db: Db, ctx: TCtx, i: { customerId?: string; contactName?: string; contactEmail?: string; branchId?: string; subject: string; details?: string }) {
  if (!i.customerId && !i.contactName) throw new UserError("Choose a customer or enter a contact name.", { contact_name: "Required" });
  const number = await num(db, ctx.tenant.id, "enquiry");
  const id = (await db.query("insert into enquiries(tenant_id,number,customer_id,contact_name,contact_email,branch_id,subject,details,created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id", [ctx.tenant.id, number, i.customerId || null, i.contactName || null, i.contactEmail || null, i.branchId || null, i.subject, i.details || null, ctx.user.id])).rows[0].id;
  return { id, number };
}

// ---------- pick / pack ----------
export async function createPickList(db: Db, ctx: TCtx, orderId: string) {
  const o = (await db.query("select status from sales_orders where id=$1 for update", [orderId])).rows[0]; if (!o || !["confirmed", "partially_fulfilled"].includes(o.status)) throw new UserError("Pick lists are for confirmed orders.");
  if ((await db.query("select 1 from pick_lists where order_id=$1 and status in ('picking','picked','packed')", [orderId])).rowCount) throw new UserError("An open pick list already exists for this order.");
  const reserved = Number((await db.query("select coalesce(sum(reserved_qty),0) s from sales_order_lines where order_id=$1", [orderId])).rows[0].s); if (!reserved) throw new UserError("Nothing is reserved to pick yet.");
  const number = await num(db, ctx.tenant.id, "pick_list");
  return (await db.query("insert into pick_lists(tenant_id,order_id,number,created_by) values ($1,$2,$3,$4) returning id", [ctx.tenant.id, orderId, number, ctx.user.id])).rows[0].id as string;
}
export async function advancePick(db: Db, ctx: TCtx, id: string, to: "picked" | "packed", packages?: number, bin?: string) {
  const p = (await db.query("select * from pick_lists where id=$1 and tenant_id=$2 for update", [id, ctx.tenant.id])).rows[0]; if (!p) throw new UserError("Pick list not found");
  if (to === "picked" && p.status !== "picking") throw new UserError(`Already ${p.status}.`);
  if (to === "packed" && p.status !== "picked") throw new UserError("Mark it picked before packing.");
  if (to === "packed" && !(packages && packages > 0)) throw new UserError("Enter the number of packages.", { packages: "Required" });
  await db.query(`update pick_lists set status=$2, ${to === "picked" ? "picked_at" : "packed_at"}=now(), packages=coalesce($3,packages), bin_hint=coalesce($4,bin_hint) where id=$1`, [id, to, packages ?? null, bin ?? null]);
}

// ---------- replacement ----------
export async function createReplacement(db: Db, ctx: TCtx, returnId: string) {
  const r = (await db.query("select r.*, o.customer_id, o.branch_id, o.warehouse_id, o.number onum from customer_returns r join sales_orders o on o.id=r.order_id and o.tenant_id=r.tenant_id where r.id=$1 and r.tenant_id=$2", [returnId, ctx.tenant.id])).rows[0];
  if (!r || r.status !== "closed") throw new UserError("Inspect the return before sending a replacement.");
  if ((await db.query("select 1 from sales_orders where replaces_return_id=$1", [returnId])).rowCount) throw new UserError("A replacement order already exists for this return.");
  const it = (await db.query("select i.name, i.base_unit, coalesce(t.rate_bps,0) rate from items i left join tax_codes t on t.id=i.tax_code_id and t.tenant_id=i.tenant_id where i.id=$1", [r.item_id])).rows[0];
  const o = await createOrderRaw(db, ctx, { customerId: r.customer_id, branchId: r.branch_id, warehouseId: r.warehouse_id, notes: `Replacement for return ${r.number} (order ${r.onum}) — no charge`, lines: [{ itemId: r.item_id, itemName: it.name, kind: "goods", qtyBase: r.qty, uomQty: r.qty, uom: it.base_unit, factorMilli: 1000, pricePerUom: 0, discountBps: 0, taxBps: 0, net: 0, tax: 0, total: 0 }] });
  await db.query("update sales_orders set replaces_return_id=$2 where id=$1", [o.id, returnId]);
  return o;
}

// ---------- GST display split ----------
/** Intra-state supply (same 2-digit GSTIN state code) shows CGST+SGST halves; otherwise IGST. Ledger keeps one Output-tax account. */
export function gstSplit(tax: number, sellerGstin?: string | null, buyerGstin?: string | null) {
  const s = sellerGstin?.slice(0, 2), b = buyerGstin?.slice(0, 2);
  if (!s || !b) return { kind: "unknown" as const, tax };
  if (s === b) { const c = Math.floor(tax / 2); return { kind: "intra" as const, cgst: c, sgst: tax - c }; }
  return { kind: "inter" as const, igst: tax };
}
