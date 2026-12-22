import { addDays, parse } from "./dates";
/**
 * Capacity rules (pure). A work centre's "hours per day" is its shift length; every active machine in it offers those hours
 * (a work centre with no machines counts as one). Exceptions replace the shift hours of a date, and the most specific one wins:
 * machine, then work centre, then whole plant.
 */
export type CapWc = { id: string; plantId: string; hoursPerDay: number; machineIds: string[] };
export type CapException = { plantId: string; workCentreId: string | null; machineId: string | null; day: string; hours: number };
export type CapOp = { id: string; workCentreId: string; machineId: string | null; start: string; end: string; remainingMin: number };
export type CapCell = { day: string; available: number; load: number };

export const daysFrom = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

export function hoursOn(wc: CapWc, machineId: string | null, day: string, working: ReadonlySet<number>, ex: CapException[]): number {
  const today = ex.filter((e) => e.day === day && e.plantId === wc.plantId);
  const hit = (machineId ? today.find((e) => e.machineId === machineId) : undefined) ?? today.find((e) => e.workCentreId === wc.id && !e.machineId) ?? today.find((e) => !e.workCentreId);
  if (hit) return hit.hours;
  return working.has(parse(day).getUTCDay()) ? wc.hoursPerDay : 0;
}
export function wcHoursOn(wc: CapWc, day: string, working: ReadonlySet<number>, ex: CapException[]): number {
  return wc.machineIds.length ? wc.machineIds.reduce((s, m) => s + hoursOn(wc, m, day, working, ex), 0) : hoursOn(wc, null, day, working, ex);
}
/**
 * Spread an operation's remaining hours evenly over the days it can run between its planned dates. Work already overdue is carried
 * to `today`. If no day in the window has capacity the whole load lands on the first day, so the clash is visible rather than lost.
 */
export function spread(op: CapOp, today: string, canRun: (day: string) => boolean): Map<string, number> {
  const start = op.start < today ? today : op.start, end = op.end < start ? start : op.end;
  const all: string[] = []; for (let d = start; d <= end; d = addDays(d, 1)) all.push(d);
  const run = all.filter(canRun); const days = run.length ? run : [start];
  return new Map(days.map((d) => [d, op.remainingMin / 60 / days.length]));
}
/** Day-by-day availability and load for one work centre, or for one of its machines when `machineId` is given. */
export function capacityRow(wc: CapWc, machineId: string | null, days: string[], ops: CapOp[], working: ReadonlySet<number>, ex: CapException[], today: string): CapCell[] {
  const load = new Map<string, number>();
  for (const op of ops) {
    if (op.workCentreId !== wc.id || (machineId && op.machineId !== machineId)) continue;
    const canRun = (d: string) => (op.machineId ? hoursOn(wc, op.machineId, d, working, ex) : wcHoursOn(wc, d, working, ex)) > 0;
    for (const [d, h] of spread(op, today, canRun)) load.set(d, (load.get(d) ?? 0) + h);
  }
  return days.map((day) => ({ day, available: machineId ? hoursOn(wc, machineId, day, working, ex) : wcHoursOn(wc, day, working, ex), load: load.get(day) ?? 0 }));
}
export const overloaded = (c: CapCell) => c.load > c.available + 1e-6;
