import { z } from "zod";
import type { Tx } from "./db";
import { UserError } from "./errors";
import type { Field, Resource } from "./resources";
import { zs } from "./action";
export function schemaFor(res: Resource, editing: boolean) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of res.fields) {
    if (editing && f.lockOnEdit) continue; let s: z.ZodTypeAny;
    switch (f.type) {
      case "text": s = zs.str(300); break; case "textarea": s = z.string().trim().max(4000); break; case "json": s = z.string().trim().min(2).max(20000); break; case "email": s = zs.email; break;
      case "number": s = zs.int(f.min ?? 0, f.max ?? 1_000_000); break;
      case "decimal": s = z.coerce.number({ invalid_type_error: "Enter a number." }).min(f.min ?? 0, `Must be at least ${f.min ?? 0}.`).max(f.max ?? 1_000_000); break;
      case "date": s = zs.date; break; case "money": s = zs.money; break; case "bool": s = z.string().optional().transform((v) => v === "on" || v === "true"); break;
      case "select": s = z.enum((f.options ?? []).map((o) => o[0]) as [string, ...string[]], { errorMap: () => ({ message: "Choose an option." }) }); break; case "ref": s = zs.uuid; break;
    }
    shape[f.name] = !f.required && f.type !== "bool" ? s.optional() : s;
  }
  return z.object(shape);
}
export async function refOptions(tx: Tx, f: Field) { return f.ref ? tx.q<{ id: string; label: string }>(`select r.id, (${f.ref.label}) as label from ${f.ref.table} r ${f.ref.where ? `where ${f.ref.where}` : ""} order by label limit 500`) : []; }
export const moneyIn = (minor: unknown) => (minor == null ? "" : (Number(minor) / 100).toFixed(2));
export async function listRows(tx: Tx, res: Resource, sp: Record<string, string | undefined>, page: { size: number; offset: number }) {
  const where: string[] = [], params: unknown[] = [];
  if (sp.q) { params.push(`%${sp.q}%`); where.push(`(${res.search.map((c) => `t.${c}::text ilike $${params.length}`).join(" or ")})`); }
  for (const f of res.fields.filter((x) => x.filter && sp[x.name])) { params.push(sp[f.name]); where.push(`t.${f.name}::text = $${params.length}`); }
  if (res.archive && sp.show !== "all") where.push(`t.${res.archive} = true`);
  const refs = res.fields.filter((f) => f.type === "ref" && f.ref);
  const joins = refs.map((f) => `left join ${f.ref!.table} r_${f.name} on r_${f.name}.id = t.${f.name}`);
  const sel = refs.map((f) => `(${f.ref!.label.replace(/\br\./g, `r_${f.name}.`)}) as ${f.name}__label`);
  const sf = res.fields.find((f) => f.name === sp.sort && f.list);
  const order = sf ? `t.${sf.name} ${sp.dir === "desc" ? "desc" : "asc"}` : res.order.split(",").map((x) => `t.${x.trim()}`).join(", ");
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const total = (await tx.one<{ n: number }>(`select count(*)::int as n from ${res.table} t ${w}`, params)).n;
  const rows = await tx.q<Record<string, unknown>>(`select t.*${sel.length ? ", " + sel.join(", ") : ""} from ${res.table} t ${joins.join(" ")} ${w} order by ${order} limit ${page.size} offset ${page.offset}`, params);
  return { rows, total };
}
export function checkEditable(res: Resource, row: Record<string, unknown>) { const r = res.editable?.(row); if (r) throw new UserError(r); }
