import "server-only";
import { act, must, str } from "@/lib/action";
import { parseQty } from "@/lib/rules/units";
import { parseInr } from "@/lib/rules/money";
import type { createClient } from "@/lib/supabase/server";

type Sb = Awaited<ReturnType<typeof createClient>>;
/** Units per item: { itemId: { box: 12 } } */
export async function unitsOf(sb: Sb, ids: string[]): Promise<Record<string, Record<string, string>>> {
  const { data } = await sb.from("item_units").select("item_id,unit,factor").in("item_id", ids);
  const out: Record<string, Record<string, string>> = {};
  for (const u of data ?? []) (out[u.item_id] ??= {})[u.unit] = String(u.factor);
  return out;
}
export type Line = { item_id: string; qty: number; discount_bp: number; unit_price_paise?: number };
/** Reads item_0/qty_0/disc_0/price_0 … rows. Quantities may use an alternate unit ("2 box"). */
export async function readLines(sb: Sb, f: FormData, rows = 8): Promise<Line[]> {
  const idx = Array.from({ length: rows }, (_, i) => i).filter((i) => str(f, `item_${i}`));
  if (!idx.length) throw new Error("Add at least one line");
  const units = await unitsOf(sb, idx.map((i) => str(f, `item_${i}`)));
  return idx.map((i) => {
    const item_id = str(f, `item_${i}`), q = parseQty(str(f, `qty_${i}`), units[item_id]);
    if (q.error !== undefined) throw new Error(`Line ${i + 1}: ${q.error}`);
    const d = str(f, `disc_${i}`); if (d && !(Number(d) >= 0 && Number(d) <= 100)) throw new Error(`Line ${i + 1}: discount must be 0 to 100`);
    const p = str(f, `price_${i}`);
    return { item_id, qty: q.qty, discount_bp: d ? Math.round(Number(d) * 100) : 0, ...(p ? { unit_price_paise: parseInr(p) } : {}) };
  });
}
/** One database function, back to the same page. */
export const call = (back: string, ok: string, fn: string, args: Record<string, unknown>, to?: (id: string) => string) =>
  act(back, back, ok, async (sb) => { const r = must(await sb.rpc(fn, args)); return to ? to(String(r)) : undefined; });
