"use server";
import { act, must, num, str } from "@/lib/action";
import { call, readLines, unitsOf } from "@/lib/lines";
import { parseInr } from "@/lib/rules/money";
import { parseQty } from "@/lib/rules/units";
import { parseLots, totalQty, type Tracking } from "@/lib/rules/lots";
import { customFromForm, type Entity } from "@/lib/customfields";
import { parseOpening, type OpeningKind } from "@/lib/rules/opening";

const by = (f: FormData, prefix: string) => [...f.keys()].filter((k) => k.startsWith(prefix)).map((k) => [k.slice(prefix.length), str(f, k)] as const);
const qtyFor = async (sb: any, item: string, text: string) => { const q = parseQty(text, (await unitsOf(sb, [item]))[item]); if (q.error !== undefined) throw new Error(q.error); return q.qty; };

// ---- editing master records
const MASTERS: Record<string, Entity> = { customers: "customer", suppliers: "supplier", items: "item" };
export async function updateMaster(f: FormData) {
  const table = str(f, "table"), id = str(f, "id"), ent = MASTERS[table]; if (!ent) throw new Error("bad table");
  const back = `/app/${table}/${id}`;
  await act(back, back, "Changes saved", async (sb) => {
    const custom = await customFromForm(sb, ent, f);
    const { data: old } = await sb.from(table).select("custom").eq("id", id).single();
    const row: Record<string, unknown> = { name: str(f, "name"), custom: { ...(old?.custom ?? {}), ...custom } };
    if (table === "items") Object.assign(row, { sku: str(f, "sku"), unit: str(f, "unit") || "nos", sale_price_paise: parseInr(str(f, "price") || "0"), tax_code_id: str(f, "tax_code_id") || null, reorder_level: num(f, "reorder") || 0, barcode: str(f, "barcode") || null, ...(f.has("tracking") ? { tracking: str(f, "tracking") } : {}) });
    else Object.assign(row, { email: str(f, "email") || null, phone: str(f, "phone") || null, gstin: str(f, "gstin").toUpperCase() || null });
    if (table === "customers") { const t = Number(str(f, "terms")); if (!Number.isInteger(t) || t < 0 || t > 365) throw new Error("Payment terms must be 0 to 365 days"); Object.assign(row, { credit_limit_paise: str(f, "credit_limit") ? parseInr(str(f, "credit_limit")) : null, payment_terms_days: t }); }
    if (!must(await sb.from(table).update(row).eq("id", id).select("id"))?.length) throw new Error("You cannot change this record");
  });
}
export async function revalueItem(f: FormData) { await call(`/app/items/${str(f, "id")}`, "Stock revalued", "revalue_item", { p_item: str(f, "id"), p_cost_paise: parseInr(str(f, "cost")), p_reason: str(f, "reason") }); }
export async function addUnit(f: FormData) { await call(`/app/items/${str(f, "id")}`, "Unit saved", "set_item_unit", { p_item: str(f, "id"), p_unit: str(f, "unit"), p_factor: str(f, "factor") }); }
export async function removeUnit(f: FormData) { await call(`/app/items/${str(f, "id")}`, "Unit removed", "remove_item_unit", { p_id: str(f, "unit_id") }); }

// ---- enquiries & quotations
export async function addEnquiry(f: FormData) { await call("/app/enquiries", "Enquiry recorded", "create_enquiry", { p_name: str(f, "name"), p_contact: str(f, "contact"), p_details: str(f, "details"), p_customer: str(f, "customer") || null }); }
export async function loseEnquiry(f: FormData) { await call("/app/enquiries", "Enquiry closed", "close_enquiry", { p_id: str(f, "id"), p_reason: str(f, "reason") }); }
export async function saveQuotation(f: FormData) {
  const rev = str(f, "revises"), enq = str(f, "enquiry"), back = `/app/quotations/new${rev ? `?revise=${rev}` : enq ? `?enquiry=${enq}` : ""}`;
  await act(back, "/app/quotations", "Quotation saved", async (sb) => `/app/quotations/${must(await sb.rpc("create_quotation", { p_customer: str(f, "customer"), p_warehouse: str(f, "warehouse"), p_lines: await readLines(sb, f, 30), p_valid_until: str(f, "valid"), p_notes: str(f, "notes"), p_enquiry: enq || null, p_revises: rev || null }))}`);
}
export async function sendQuote(f: FormData) { await call(`/app/quotations/${str(f, "id")}`, "Marked as sent", "send_quotation", { p_id: str(f, "id") }); }
export async function acceptQuote(f: FormData) { await call(`/app/quotations/${str(f, "id")}`, "Accepted. This is the draft order.", "accept_quotation", { p_id: str(f, "id") }, (id) => `/app/sales/${id}`); }
export async function rejectQuote(f: FormData) { await call(`/app/quotations/${str(f, "id")}`, "Recorded as rejected", "reject_quotation", { p_id: str(f, "id"), p_reason: str(f, "reason") }); }

// ---- order amendment
export async function amendOrder(f: FormData) {
  const id = str(f, "id"), back = `/app/sales/${id}`;
  await act(back, back, "Order amended", async (sb) => {
    const { data: ls } = await sb.from("sales_order_lines").select("id,item_id,qty").eq("order_id", id);
    const units = await unitsOf(sb, [...(ls ?? []).map((l: any) => l.item_id), str(f, "new_item")].filter(Boolean)), ch: object[] = [];
    for (const l of (ls ?? []) as any[]) {
      const t = str(f, `am_${l.id}`); if (t === "") continue;
      const q = /^0(\.0+)?$/.test(t) ? { qty: 0 } : parseQty(t, units[l.item_id]); if (q.error !== undefined) throw new Error(q.error);
      if (q.qty !== Number(l.qty)) ch.push({ line_id: l.id, qty: q.qty });
    }
    if (str(f, "new_item")) { const q = parseQty(str(f, "new_qty"), units[str(f, "new_item")]); if (q.error !== undefined) throw new Error(`New line: ${q.error}`); ch.push({ item_id: str(f, "new_item"), qty: q.qty }); }
    must(await sb.rpc("amend_sales_order", { p_order: id, p_changes: ch, p_reason: str(f, "reason") }));
  });
}

// ---- purchasing
export async function newRequest(f: FormData) { await act("/app/purchasing", "/app/purchasing", "Purchase request created", async (sb) => { must(await sb.rpc("create_purchase_request", { p_item: str(f, "item"), p_warehouse: str(f, "warehouse"), p_qty: await qtyFor(sb, str(f, "item"), str(f, "qty")) })); }); }
export async function reorderNow() { await act("/app/purchasing", "/app/purchasing", "Reorder check finished", async (sb) => { const n = must(await sb.rpc("request_reorders")); return `/app/purchasing?made=${n}`; }); }
export async function inviteQuotes(f: FormData) { await call(`/app/purchasing/requests/${str(f, "id")}`, "Suppliers added", "invite_quotes", { p_request: str(f, "id"), p_suppliers: f.getAll("supplier").map(String) }); }
export async function recordQuote(f: FormData) { await call(`/app/purchasing/requests/${str(f, "id")}`, "Quote recorded", "record_quote", { p_quote: str(f, "quote"), p_unit_cost_paise: parseInr(str(f, "cost")), p_lead_days: str(f, "days") ? num(f, "days") : null, p_notes: str(f, "notes") }); }
export async function chooseQuote(f: FormData) { await call(`/app/purchasing/requests/${str(f, "id")}`, "Purchase order created", "choose_quote", { p_quote: str(f, "quote"), p_reason: str(f, "reason") || null }, (id) => `/app/purchasing/${id}`); }
export async function ackPo(f: FormData) { await call(`/app/purchasing/${str(f, "id")}`, "Acknowledgement saved", "acknowledge_po", { p_po: str(f, "id"), p_ref: str(f, "ref"), p_promised: str(f, "date") || null }); }
export async function cancelPo(f: FormData) { await call(`/app/purchasing/${str(f, "id")}`, "Purchase order cancelled", "cancel_po", { p_po: str(f, "id"), p_reason: str(f, "reason") }); }
export async function returnGoods(f: FormData) {
  const back = `/app/purchasing/${str(f, "id")}`;
  await act(back, back, "Return posted", async (sb) => {
    const { data: l } = await sb.from("purchase_order_lines").select("item_id, items(tracking)").eq("id", str(f, "line")).single();
    const tr = ((l as any)?.items?.tracking ?? "none") as Tracking, text = str(f, "lots"); let lots: { code: string; qty: number }[] | null = null, qty: number;
    if (tr !== "none" && text) { const p = parseLots(text, tr); if (p.errors.length) throw new Error(p.errors[0]); lots = p.lots.map((x) => ({ code: x.code, qty: x.qty })); qty = totalQty(p.lots); } else qty = await qtyFor(sb, l!.item_id, str(f, "qty"));
    must(await sb.rpc("return_to_supplier", { p_po_line: str(f, "line"), p_qty: qty, p_reason: str(f, "reason"), p_lots: lots, p_bill: str(f, "bill") || null }));
  });
}
export async function payOpenBill(f: FormData) { await call("/app/finance/bills", "Payment recorded", "pay_supplier_bill", { p_bill: str(f, "bill"), p_amount_paise: parseInr(str(f, "amount")) }); }

// ---- warehouse
export async function addBin(f: FormData) { await call("/app/inventory/bins", "Bin added", "create_bin", { p_warehouse: str(f, "warehouse"), p_code: str(f, "code") }); }
export async function putAway(f: FormData) { await act("/app/inventory/bins", "/app/inventory/bins", "Stock moved", async (sb) => { must(await sb.rpc("putaway", { p_item: str(f, "item"), p_to_bin: str(f, "to"), p_qty: await qtyFor(sb, str(f, "item"), str(f, "qty")), p_from_bin: str(f, "from") || null })); }); }
export async function startPick(f: FormData) { await call(`/app/sales/${str(f, "id")}`, "Pick list created", "create_pick", { p_order: str(f, "id") }, (id) => `/app/inventory/picks/${id}`); }
export async function confirmPick(f: FormData) { await call(`/app/inventory/picks/${str(f, "id")}`, "Pick confirmed", "confirm_pick", { p_pick: str(f, "id"), p_lines: by(f, "pk_").map(([id, v]) => ({ id, picked: v === "" ? null : Number(v) })).filter((l) => l.picked !== null) }); }
export async function packPick(f: FormData) { await call(`/app/inventory/picks/${str(f, "id")}`, "Packed", "pack_pick", { p_pick: str(f, "id"), p_packages: num(f, "packages"), p_weight: str(f, "weight") ? num(f, "weight") : null }); }
export async function shipPick(f: FormData) { await call(`/app/inventory/picks/${str(f, "id")}`, "Shipped", "ship_pick", { p_pick: str(f, "id"), p_carrier_ref: str(f, "carrier") || null }); }
export async function cancelPick(f: FormData) { await call(`/app/inventory/picks/${str(f, "id")}`, "Pick list cancelled", "cancel_pick", { p_pick: str(f, "id") }); }
export async function startCount(f: FormData) { await call("/app/inventory/counts", "Count started", "start_count", { p_warehouse: str(f, "warehouse") }, (id) => `/app/inventory/counts/${id}`); }
export async function saveCount(f: FormData) {
  const rows = by(f, "ct_").filter(([, v]) => v !== "").map(([id, v]) => ({ id, counted: v }));
  await call(`/app/inventory/counts/${str(f, "id")}?page=${str(f, "page") || 1}`, "Count saved", "save_count", { p_count: str(f, "id"), p_lines: rows });
}
export async function postCount(f: FormData) { await call(`/app/inventory/counts/${str(f, "id")}`, "Count posted; stock corrected", "post_count", { p_count: str(f, "id") }); }
export async function cancelCount(f: FormData) { await call(`/app/inventory/counts/${str(f, "id")}`, "Count cancelled", "cancel_count", { p_count: str(f, "id") }); }

// ---- finance
export async function creditAndRefund(f: FormData) {
  const lines = by(f, "q_").map(([id, v]) => ({ invoice_line_id: id, qty: Number(v) })).filter((l) => l.qty > 0), back = `/app/invoices/${str(f, "invoice")}`;
  await act(back, back, "Credit note issued and refund recorded", async (sb) => { if (!lines.length) throw new Error("Enter a quantity to credit"); must(await sb.rpc("credit_and_refund", { p_invoice: str(f, "invoice"), p_lines: lines, p_reason: str(f, "reason"), p_restock: f.get("restock") === "on", p_method: str(f, "method"), p_reference: str(f, "reference") || null })); });
}
export async function recordExpense(f: FormData) { await call("/app/finance/expenses", "Expense recorded", "record_expense", { p_account: str(f, "account"), p_date: str(f, "date"), p_desc: str(f, "description"), p_net: parseInr(str(f, "net")), p_tax: str(f, "tax") ? parseInr(str(f, "tax")) : 0, p_reference: str(f, "reference") || null }); }
export async function addAccount(f: FormData) {
  await act("/app/finance/expenses", "/app/finance/expenses", "Account added", async (sb) => { must(await sb.from("accounts").insert({ tenant_id: (await sb.rpc("current_tenant")).data, code: str(f, "code"), name: str(f, "name"), type: str(f, "type") }).select("id")); });
}
async function csv(back: string, f: FormData, kind: OpeningKind, run: (sb: any, rows: object[]) => Promise<number>) {
  await act(back, back, "Imported", async (sb) => {
    const file = f.get("file"); if (!(file instanceof File) || !file.size) throw new Error("Choose a CSV file"); if (file.size > 2_000_000) throw new Error("The file is larger than 2 MB");
    const { rows, errors } = parseOpening(kind, await file.text());
    if (errors.length) throw new Error(`Nothing was imported. ${errors.slice(0, 6).join(" · ")}${errors.length > 6 ? ` · and ${errors.length - 6} more` : ""}`);
    return `${back}?rows=${await run(sb, rows)}`;
  });
}
export async function importOpening(f: FormData) { const k = str(f, "kind") as OpeningKind; if (!["customer", "supplier", "stock", "account"].includes(k)) throw new Error("bad kind"); await csv("/app/finance/opening", f, k, async (sb, rows) => must(await sb.rpc("import_opening", { p_kind: k, p_date: str(f, "date"), p_rows: rows })) as number); }
export async function importAttendance(f: FormData) { await csv("/app/people/attendance", f, "attendance", async (sb, rows) => must(await sb.rpc("mark_attendance", { p_rows: rows })) as number); }

// ---- projects & people
export async function addTask(f: FormData) { await call(`/app/projects/${str(f, "project")}`, "Task added", "add_task", { p_project: str(f, "project"), p_title: str(f, "title"), p_assignee: str(f, "assignee") || null, p_due: str(f, "due") || null }); }
export async function setTask(f: FormData) { await call(`/app/projects/${str(f, "project")}`, "Task updated", "set_task", { p_task: str(f, "id"), p_status: str(f, "status"), p_assignee: str(f, "assignee") || null }); }
export async function addDepartment(f: FormData) { await call("/app/people", "Department added", "add_department", { p_name: str(f, "name") }); }
export async function saveEmployee(f: FormData) {
  const id = str(f, "id"), back = `/app/people/${id}`;
  await act(back, back, "Employee saved", async (sb) => { if (!must(await sb.from("employees").update({ full_name: str(f, "name"), job_title: str(f, "title"), email: str(f, "email") || null, phone: str(f, "phone") || null, branch_id: str(f, "branch") || null, department_id: str(f, "department") || null }).eq("id", id).select("id"))?.length) throw new Error("You cannot change this record"); });
}
export async function tickItem(f: FormData) { await call(`/app/people/${str(f, "employee")}`, "Checklist updated", "tick_checklist", { p_id: str(f, "id"), p_done: str(f, "done") === "true" }); }
export async function addCheck(f: FormData) { await call(`/app/people/${str(f, "employee")}`, "Checklist item added", "add_checklist_item", { p_employee: str(f, "employee"), p_phase: str(f, "phase"), p_title: str(f, "title") }); }
export async function markDay(f: FormData) { const day = str(f, "day"); await call(`/app/people/attendance?day=${day}`, "Attendance saved", "mark_attendance", { p_rows: by(f, "st_").filter(([, v]) => v).map(([code, status]) => ({ code, day, status, hours: str(f, `hr_${code}`) })) }); }
export async function addShift(f: FormData) { await call(`/app/people/roster?week=${str(f, "week")}`, "Shift added", "add_shift", { p_employee: str(f, "employee"), p_day: str(f, "day"), p_starts: str(f, "starts"), p_ends: str(f, "ends"), p_note: str(f, "note") }); }
export async function removeShift(f: FormData) { await call(`/app/people/roster?week=${str(f, "week")}`, "Shift removed", "remove_shift", { p_id: str(f, "id") }); }

// ---- workspace care
export async function grantSupport(f: FormData) { await call("/app/settings", "Support access allowed", "grant_support", { p_reason: str(f, "reason"), p_hours: num(f, "hours") }); }
export async function revokeSupport() { await call("/app/settings", "Support access ended", "revoke_support", {}); }
export async function closeWorkspace(f: FormData) { await call("/app/settings", "The workspace is now read-only and will close in 30 days", "close_workspace", { p_confirm_name: str(f, "confirm") }); }
export async function keepWorkspace() { await call("/app/settings", "Closure cancelled", "keep_workspace", {}); }
