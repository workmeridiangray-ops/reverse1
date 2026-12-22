import { type BomDef, BomCycleError, componentQty } from "./bom";
import { roundPaise } from "./money";
export type StdOp = { setupMin: number; runMinPerUnit: number; rateHourPaise: number; overheadPct: number };
export type StdItem = { id: string; lotSize: number; currentPaise: number; bought?: number; manual?: number };   // bought = cost to use when there is nothing to roll up
export type StdCost = { material: number; labour: number; overhead: number; total: number; source: "rolled_up" | "bought" | "manual" };
/**
 * Standard unit cost of every item (see docs/costing.md): material = Σ component need (with yield and scrap) × component standard;
 * labour = (setup ÷ lot size + run) minutes at the work-centre rate; overhead = labour × overhead %. Components are costed first.
 * An item with neither a BOM nor a routing keeps its bought cost. A manual cost wins and is carried up into parents.
 */
export function rollUpStandards(items: StdItem[], getBom: (id: string) => BomDef | undefined, getOps: (id: string) => StdOp[] | undefined): Map<string, StdCost> {
  const byId = new Map(items.map((i) => [i.id, i])); const out = new Map<string, StdCost>();
  const flat = (p: number, source: StdCost["source"]): StdCost => ({ material: p, labour: 0, overhead: 0, total: p, source });
  const cost = (id: string, stack: string[]): StdCost => {
    const done = out.get(id); if (done) return done;
    if (stack.includes(id)) throw new BomCycleError([...stack, id]);
    const it = byId.get(id); const bom = getBom(id), ops = getOps(id); let r: StdCost;
    if (it?.manual !== undefined) r = flat(it.manual, "manual");
    else if (!it || (!bom && !ops?.length)) r = flat(it?.bought ?? it?.currentPaise ?? 0, "bought");
    else {
      const material = roundPaise((bom?.lines ?? []).reduce((s, l) => s + componentQty(1, l, bom!.yieldPct) * cost(l.component, [...stack, id]).total, 0));
      let lab = 0, oh = 0; for (const o of ops ?? []) { const v = ((o.setupMin / it.lotSize + o.runMinPerUnit) / 60) * o.rateHourPaise; lab += v; oh += v * (o.overheadPct / 100); }
      const labour = roundPaise(lab), overhead = roundPaise(oh); r = { material, labour, overhead, total: material + labour + overhead, source: "rolled_up" };
    }
    out.set(id, r); return r;
  };
  for (const i of items) cost(i.id, []);
  return out;
}
