"use server";
import { tenantAction, formObj, type ActionResult } from "@/lib/actions";
import { UserError } from "@/lib/errors";
import { parseMoney, parseQty } from "@/lib/money";
import { audit } from "@/lib/audit";
import { parseCsv } from "@/lib/csv";
import { createRfq, recordRfqQuote, awardRfq, createEnquiry, createPickList, advancePick, createReplacement } from "@/lib/erp/extras";
import { readLines } from "@/lib/erp/lines";

const money = (v: string, k: string) => { try { return parseMoney(v); } catch (e: any) { throw new UserError(e.message, { [k]: e.message }); } };
const snapshot = async (db: any, ctx: any, area: string, data: object) => {
  const v = Number((await db.query("select coalesce(max(version),0)+1 v from config_versions where tenant_id=$1 and area=$2", [ctx.tenant.id, area])).rows[0].v);
  await db.query("insert into config_versions(tenant_id,area,version,snapshot,changed_by) values ($1,$2,$3,$4,$5)", [ctx.tenant.id, area, v, JSON.stringify(data), ctx.user.id]); return v;
};

export async function createEnquiryAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("sales.create", form, async (ctx, db) => {
    const f = formObj(form); if (!f.subject) throw new UserError("Describe the enquiry.", { subject: "Required" });
    const e = await createEnquiry(db, ctx, { customerId: f.customer_id, contactName: f.contact_name, contactEmail: f.contact_email, branchId: f.branch_id, subject: f.subject, details: f.details });
    return { ok: true, message: `Enquiry ${e.number} logged.` };
  });
}
export async function enquiryStatusAction(id: string, status: "won" | "lost", _p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("sales.create", form, async (ctx, db) => {
    const reason = formObj(form).reason ?? ""; if (status === "lost" && reason.length < 3) throw new UserError("Say why it was lost.", { reason: "Required" });
    await db.query("update enquiries set status=$2, lost_reason=$3 where id=$1 and tenant_id=$4", [id, status, reason || null, ctx.tenant.id]); return { ok: true };
  });
}
export async function setEnquiryStageAction(id: string, _p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("sales.create", form, async (ctx, db) => { await db.query("update enquiries set stage=nullif($2,'') where id=$1 and tenant_id=$3", [id, formObj(form).stage ?? "", ctx.tenant.id]); return { ok: true }; });
}
export async function createRfqAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("procurement.create", form, async (ctx, db) => {
    const f = formObj(form); if (!f.branch_id) throw new UserError("Choose a branch.", { branch_id: "Required" });
    const lines = readLines(form).map((l) => ({ itemId: l.itemId, qty: parseQty(l.qty) }));
    const r = await createRfq(db, ctx, { branchId: f.branch_id, closesOn: f.closes_on, supplierIds: (form.getAll("supplier_ids") as string[]).filter(Boolean), lines });
    return { ok: true, message: `${r.number} created.`, redirectTo: `/app/procurement/rfqs/${r.id}` };
  });
}
export async function rfqQuoteAction(rfqId: string, supplierId: string, _p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("procurement.create", form, async (ctx, db) => {
    const f = formObj(form); const prices: Record<string, number> = {};
    for (const [k, v] of Object.entries(f)) if (k.startsWith("price_") && v !== "") prices[k.slice(6)] = money(v, k);
    await recordRfqQuote(db, ctx, rfqId, supplierId, prices, f.lead ? Number(f.lead) : undefined, f.note); return { ok: true, message: "Quotation recorded." };
  });
}
export async function awardRfqAction(rfqId: string, supplierId: string, _p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("procurement.approve", form, async (ctx, db) => {
    const f = formObj(form); if (!f.warehouse_id) throw new UserError("Choose the receiving warehouse.", { warehouse_id: "Required" });
    const po = await awardRfq(db, ctx, rfqId, supplierId, f.warehouse_id, f.reason ?? ""); return { ok: true, message: `Awarded. Draft purchase order ${po.number} created at the quoted prices.`, redirectTo: `/app/procurement/orders/${po.id}` };
  });
}
export async function cancelRfqAction(id: string): Promise<ActionResult> {
  return tenantAction("procurement.create", null, async (ctx, db) => { await db.query("update rfqs set status='cancelled' where id=$1 and tenant_id=$2 and status='open'", [id, ctx.tenant.id]); return { ok: true }; });
}
export async function createPickAction(orderId: string): Promise<ActionResult> {
  return tenantAction("inventory.post", null, async (ctx, db) => { await createPickList(db, ctx, orderId); return { ok: true, message: "Pick list created.", redirectTo: "/app/fulfilment/picking" }; });
}
export async function advancePickAction(id: string, to: "picked" | "packed", _p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("inventory.post", form, async (ctx, db) => { const f = formObj(form); await advancePick(db, ctx, id, to, f.packages ? Number(f.packages) : undefined, f.bin); return { ok: true, message: to === "picked" ? "Marked picked." : "Marked packed — ready to dispatch." }; });
}
export async function replacementAction(returnId: string): Promise<ActionResult> {
  return tenantAction("sales.create", null, async (ctx, db) => { const o = await createReplacement(db, ctx, returnId); return { ok: true, message: `Replacement order ${o.number} created (no charge).`, redirectTo: `/app/sales/orders/${o.id}` }; });
}
export async function putawayAction(id: string, _p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("inventory.post", form, async (ctx, db) => {
    const bin = formObj(form).bin_id; if (!bin) throw new UserError("Choose a bin.", { bin_id: "Required" });
    const r = await db.query("update putaways set status='done', bin_id=$2, done_at=now(), done_by=$3 where id=$1 and tenant_id=$4 and status='pending'", [id, bin, ctx.user.id, ctx.tenant.id]); if (!r.rowCount) throw new UserError("Already put away."); return { ok: true, message: "Put away." };
  });
}
export async function addAccountAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("finance.period", form, async (ctx, db) => {
    const f = formObj(form); if (!/^\d{4,6}$/.test(f.code ?? "")) throw new UserError("Code must be 4–6 digits.", { code: "Invalid" }); if (!f.name) throw new UserError("Name is required.", { name: "Required" });
    if (!["asset", "liability", "equity", "income", "expense"].includes(f.type)) throw new UserError("Choose a type.", { type: "Required" });
    await db.query("insert into accounts(tenant_id,code,name,type) values ($1,$2,$3,$4)", [ctx.tenant.id, f.code, f.name, f.type]);
    await audit(db, { tenantId: ctx.tenant.id, actorUserId: ctx.user.id, action: "account.created", detail: { code: f.code } }); return { ok: true, message: "Account added. System posting rules are unchanged." };
  });
}
export async function retireAccountAction(id: string): Promise<ActionResult> {
  return tenantAction("finance.period", null, async (ctx, db) => {
    const a = (await db.query("select system_key from accounts where id=$1 and tenant_id=$2", [id, ctx.tenant.id])).rows[0]; if (!a) throw new UserError("Not found"); if (a.system_key) throw new UserError("System accounts used by automatic postings can’t be retired.");
    const bal = Number((await db.query("select coalesce(sum(debit_paise-credit_paise),0) b from journal_lines where account_id=$1", [id])).rows[0].b); if (bal !== 0) throw new UserError("This account has a balance; clear it first.");
    await db.query("update accounts set status='retired' where id=$1", [id]); return { ok: true };
  });
}
export async function saveToleranceAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("config.manage", form, async (ctx, db) => {
    const f = formObj(form); const q = Math.round(Number(f.qty_pct) * 100), p = Math.round(Number(f.price_pct) * 100);
    if (!(q >= 0 && q <= 2000 && p >= 0 && p <= 2000)) throw new UserError("Tolerances must be between 0% and 20%.");
    await db.query("update tenants set setup = setup || jsonb_build_object('match_tolerance', jsonb_build_object('qtyBps',$2::int,'priceBps',$3::int), 'require_pick_pack', $4::boolean) where id=$1", [ctx.tenant.id, q, p, f.require_pick_pack === "on"]);
    const v = await snapshot(db, ctx, "matching", { qtyBps: q, priceBps: p, requirePickPack: f.require_pick_pack === "on" }); await audit(db, { tenantId: ctx.tenant.id, actorUserId: ctx.user.id, action: "config.matching_updated", detail: { version: v } });
    return { ok: true, message: `Saved as configuration version ${v}. Applies to new bills and dispatches.` };
  });
}
export async function saveTemplateAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("config.manage", form, async (ctx, db) => {
    const f = formObj(form); if (!["invoice", "quote", "purchase_order", "delivery_note"].includes(f.doc_type)) throw new UserError("Choose a document.");
    for (const k of ["header_text", "footer_text", "terms_text"]) if ((f[k] ?? "").length > 1000) throw new UserError("Keep each text under 1000 characters.", { [k]: "Too long" });
    await db.query("insert into doc_templates(tenant_id,doc_type,header_text,footer_text,terms_text,updated_by) values ($1,$2,$3,$4,$5,$6) on conflict (tenant_id,doc_type) do update set header_text=excluded.header_text, footer_text=excluded.footer_text, terms_text=excluded.terms_text, version=doc_templates.version+1, updated_by=excluded.updated_by, updated_at=now()", [ctx.tenant.id, f.doc_type, f.header_text ?? "", f.footer_text ?? "", f.terms_text ?? "", ctx.user.id]);
    const v = await snapshot(db, ctx, "template:" + f.doc_type, { header: f.header_text, footer: f.footer_text, terms: f.terms_text }); return { ok: true, message: `Template saved (version ${v}). Plain text only; it cannot change accounting.` };
  });
}
export async function addStatusAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("config.manage", form, async (ctx, db) => { const f = formObj(form); if (!f.label) throw new UserError("Enter a label.", { label: "Required" }); await db.query("insert into custom_statuses(tenant_id,entity,label,sort) values ($1,'enquiry',$2,(select coalesce(max(sort),0)+1 from custom_statuses where tenant_id=$1))", [ctx.tenant.id, f.label]); return { ok: true, message: "Stage added to enquiries." }; });
}
export async function retireStatusAction(id: string): Promise<ActionResult> {
  return tenantAction("config.manage", null, async (ctx, db) => { await db.query("update custom_statuses set status='retired' where id=$1 and tenant_id=$2", [id, ctx.tenant.id]); return { ok: true }; });
}
export async function importAttendanceAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("hr.manage", form, async (ctx, db) => {
    const file = form.get("file"); if (!(file instanceof File) || !file.size) throw new UserError("Choose a CSV file.", { file: "Required" }); if (file.size > 1024 * 1024) throw new UserError("File too large (1 MB max).");
    const rows = parseCsv(await file.text()); const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
    for (const h of ["employee_code", "month", "days_present", "days_absent", "days_leave"]) if (!head.includes(h)) throw new UserError(`Missing column ${h}. Columns: employee_code, month (YYYY-MM), days_present, days_absent, days_leave.`);
    const g = (r: string[], k: string) => (r[head.indexOf(k)] ?? "").trim(); const errs: string[] = []; const ops: Array<() => Promise<unknown>> = [];
    for (let i = 1; i < rows.length; i++) { const r = rows[i];
      const e = (await db.query("select id from employees where tenant_id=$1 and code=$2", [ctx.tenant.id, g(r, "employee_code")])).rows[0];
      if (!e) { errs.push(`Line ${i + 1}: unknown employee ${g(r, "employee_code")}`); continue; } if (!/^\d{4}-\d{2}$/.test(g(r, "month"))) { errs.push(`Line ${i + 1}: month must be YYYY-MM`); continue; }
      const n = ["days_present", "days_absent", "days_leave"].map((k) => Number(g(r, k))); if (n.some((x) => !Number.isInteger(x) || x < 0 || x > 31)) { errs.push(`Line ${i + 1}: day counts must be whole numbers 0–31`); continue; }
      ops.push(() => db.query("insert into attendance_summaries(tenant_id,employee_id,month,days_present,days_absent,days_leave) values ($1,$2,$3,$4,$5,$6) on conflict (tenant_id,employee_id,month) do update set days_present=excluded.days_present, days_absent=excluded.days_absent, days_leave=excluded.days_leave", [ctx.tenant.id, e.id, g(r, "month") + "-01", ...n])); }
    if (errs.length) throw new UserError(`Nothing imported. ${errs.slice(0, 8).join(" · ")}${errs.length > 8 ? ` … +${errs.length - 8} more` : ""}`);
    for (const op of ops) await op(); return { ok: true, message: `Imported ${ops.length} attendance row(s).` };
  });
}
export async function addShiftAction(_p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("hr.manage", form, async (ctx, db) => {
    const f = formObj(form); if (!f.employee_id || !f.shift_date) throw new UserError("Employee and date are required."); if (!/^\d{2}:\d{2}$/.test(f.starts ?? "") || !/^\d{2}:\d{2}$/.test(f.ends ?? "")) throw new UserError("Use HH:MM times.", { starts: "Invalid" });
    await db.query("insert into shifts(tenant_id,employee_id,shift_date,starts,ends) values ($1,$2,$3,$4,$5) on conflict (tenant_id,employee_id,shift_date) do update set starts=excluded.starts, ends=excluded.ends", [ctx.tenant.id, f.employee_id, f.shift_date, f.starts, f.ends]); return { ok: true, message: "Shift saved." };
  });
}
export async function saveViewAction(scope: string, _p: ActionResult | null, form: FormData): Promise<ActionResult> {
  return tenantAction("masters.view", form, async (ctx, db) => {
    const f = formObj(form); if (!f.name) throw new UserError("Name the view.", { name: "Required" }); if (!/^\/app\/[a-z\/-]+$/.test(scope)) throw new UserError("Bad scope");
    const q = (f.query ?? "").replace(/^\?/, ""); if (q.length > 500) throw new UserError("Filter too long.");
    await db.query("insert into saved_views(tenant_id,user_id,scope,name,query) values ($1,$2,$3,$4,$5)", [ctx.tenant.id, ctx.user.id, scope, f.name, q]); return { ok: true, message: "View saved." };
  }, { allowReadOnly: true });
}
export async function deleteViewAction(id: string): Promise<ActionResult> {
  return tenantAction("masters.view", null, async (ctx, db) => { await db.query("delete from saved_views where id=$1 and tenant_id=$2 and user_id=$3", [id, ctx.tenant.id, ctx.user.id]); return { ok: true }; }, { allowReadOnly: true });
}
