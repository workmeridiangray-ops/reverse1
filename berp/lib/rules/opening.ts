/** CSV → rows for the opening-balance and attendance imports. All-or-nothing: any error means nothing is sent. Pure. */
import { parseCsv } from "./csv";
import { parseInr } from "./money";
export type OpeningKind = "customer" | "supplier" | "stock" | "account" | "attendance";
export const OPENING_COLUMNS: Record<OpeningKind, { cols: string[]; required: string[] }> = {
  customer: { cols: ["customer", "invoice_no", "date", "amount"], required: ["customer", "invoice_no", "date", "amount"] },
  supplier: { cols: ["supplier", "bill_no", "date", "amount"], required: ["supplier", "bill_no", "date", "amount"] },
  stock: { cols: ["sku", "warehouse_code", "qty", "unit_cost", "lot", "expiry"], required: ["sku", "warehouse_code", "qty"] },
  account: { cols: ["account_code", "debit", "credit"], required: ["account_code"] },
  attendance: { cols: ["employee_code", "date", "status", "hours"], required: ["employee_code", "date", "status"] },
};
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
export function parseOpening(kind: OpeningKind, text: string): { rows: Record<string, unknown>[]; errors: string[] } {
  const spec = OPENING_COLUMNS[kind], all = parseCsv(text), errors: string[] = [], rows: Record<string, unknown>[] = [];
  if (all.length < 2) return { rows, errors: ["the file has no rows"] };
  if (all.length > 2001) return { rows, errors: ["at most 2,000 rows per file"] };
  const head = all[0]!.map((h) => h.trim().toLowerCase());
  const missing = spec.required.filter((r) => !head.includes(r)), unknown = head.filter((h) => !spec.cols.includes(h));
  if (missing.length || unknown.length) return { rows, errors: [`expected columns: ${spec.cols.join(", ")}`] };
  all.slice(1).forEach((cells, i) => {
    const line = i + 2, r = Object.fromEntries(head.map((h, j) => [h, (cells[j] ?? "").trim()])), bad = (m: string) => errors.push(`line ${line}: ${m}`), n = errors.length;
    for (const k of spec.required) if (!r[k]) bad(`${k} is required`);
    const money = (k: string) => { if (!r[k]) return 0; try { return parseInr(r[k]!); } catch { bad(`${k} "${r[k]}" is not an amount`); return 0; } };
    if (r.date && !isDate(r.date)) bad("date must look like 2026-03-31");
    if (r.expiry && !isDate(r.expiry)) bad("expiry must look like 2026-03-31");
    let out: Record<string, unknown>;
    if (kind === "customer" || kind === "supplier") out = { party: r[kind], ref: r[kind === "customer" ? "invoice_no" : "bill_no"], date: r.date, amount_paise: money("amount") };
    else if (kind === "stock") { if (r.qty && !/^\d+(\.\d{1,3})?$/.test(r.qty)) bad("qty must be a number"); out = { sku: r.sku, warehouse: r.warehouse_code, qty: r.qty, lot: r.lot ?? "", expiry: r.expiry ?? "", ...(r.unit_cost ? { cost_paise: money("unit_cost") } : {}) }; }
    else if (kind === "account") { const d = money("debit"), c = money("credit"); if ((d > 0) === (c > 0)) bad("fill either debit or credit"); out = { code: r.account_code, debit: d, credit: c }; }
    else { const s = (r.status ?? "").toLowerCase(); if (s && !["present", "half", "absent", "leave", "holiday"].includes(s)) bad("status must be present, half, absent, leave or holiday"); if (r.hours && !/^\d{1,2}(\.\d{1,2})?$/.test(r.hours)) bad("hours must be a number"); out = { code: r.employee_code, day: r.date, status: s, hours: r.hours ?? "" }; }
    if (errors.length === n) rows.push(out);
  });
  return { rows, errors };
}
