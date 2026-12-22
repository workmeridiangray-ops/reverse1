import "server-only";
import { parseCustomValues, type FieldDef } from "@/lib/rules/customfields";
import type { createClient } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof createClient>>;
export type Entity = "customer" | "supplier" | "item" | "sales_order";

export async function loadDefs(sb: Sb, entity: Entity, includeInactive = false): Promise<FieldDef[]> {
  let q = sb.from("custom_field_defs").select("id,key,label,type,options,required,active").eq("entity", entity).order("created_at");
  if (!includeInactive) q = q.eq("active", true);
  const { data } = await q;
  return (data ?? []) as FieldDef[];
}

/** Parses cf_* form values for an entity; throws one readable Error listing problems. */
export async function customFromForm(sb: Sb, entity: Entity, f: FormData, opts: { enforceRequired?: boolean } = {}): Promise<Record<string, string | number | boolean>> {
  const defs = await loadDefs(sb, entity);
  const { custom, errors } = parseCustomValues(defs, (n) => { const v = f.get(n); return typeof v === "string" ? v : null; }, opts);
  if (errors.length) throw new Error(errors.join(". "));
  return custom;
}
