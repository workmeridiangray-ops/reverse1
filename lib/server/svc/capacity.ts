import "server-only";
import type { Db } from "../db";
import { UserError } from "../db";
import { audit } from "../audit";
import { notifyPerm } from "../notify";
import { type Ctx, actor } from "./ctx";
import { capacityRow, daysFrom, overloaded, type CapException, type CapOp, type CapWc } from "@/lib/domain/capacity";
import { addDays, iso } from "@/lib/domain/dates";

const OPEN_OPS = `select o.id, o.work_centre_id, o.machine_id, o.planned_start, o.planned_end, greatest(0, o.planned_min - o.actual_min) remaining
  from wo_operations o join work_orders j on j.id=o.work_order_id where o.status<>'done' and not o.subcontract and j.status in ('released','in_progress') and o.planned_start is not null`;

async function basis(c: Db) {
  const wcs = (await c.query(`select w.id, w.code, w.name, w.plant_id, p.code plant, w.hours_per_day from work_centres w join plants p on p.id=w.plant_id order by p.code, w.code`)).rows;
  const machines = (await c.query("select id, code, name, work_centre_id, active from machines order by code")).rows;
  const cal = (await c.query("select plant_id, weekday, working from shift_calendar")).rows;
  const ex: CapException[] = (await c.query("select plant_id, work_centre_id, machine_id, day, hours from capacity_exceptions where day >= current_date - 1")).rows
    .map((e) => ({ plantId: e.plant_id, workCentreId: e.work_centre_id, machineId: e.machine_id, day: e.day, hours: Number(e.hours) }));
  const ops: CapOp[] = (await c.query(OPEN_OPS)).rows.map((o) => ({ id: o.id, workCentreId: o.work_centre_id, machineId: o.machine_id, start: o.planned_start, end: o.planned_end ?? o.planned_start, remainingMin: Number(o.remaining) }));
  const def = (w: any): CapWc => ({ id: w.id, plantId: w.plant_id, hoursPerDay: Number(w.hours_per_day), machineIds: machines.filter((m) => m.work_centre_id === w.id && m.active).map((m) => m.id) });
  /** A plant without a saved calendar works Monday to Friday, as the Setup screen shows. */
  const working = (plantId: string) => { const r = cal.filter((x) => x.plant_id === plantId); return new Set<number>(r.length ? r.filter((x) => x.working).map((x) => x.weekday) : [1, 2, 3, 4, 5]); };
  return { wcs, machines, ex, ops, def, working };
}
export async function capacityBoard(c: Db, from: string, n = 14) {
  const b = await basis(c); const days = daysFrom(from, n); const today = iso(new Date());
  return { days, centres: b.wcs.map((w) => { const d = b.def(w), wk = b.working(w.plant_id);
    return { id: w.id as string, code: w.code as string, name: w.name as string, plant: w.plant as string, cells: capacityRow(d, null, days, b.ops, wk, b.ex, today),
      unallocated: b.ops.filter((o) => o.workCentreId === w.id && !o.machineId).length,
      machines: b.machines.filter((m) => m.work_centre_id === w.id).map((m) => ({ id: m.id as string, code: m.code as string, active: m.active as boolean, cells: m.active ? capacityRow(d, m.id, days, b.ops, wk, b.ex, today) : [] })) }; }) };
}
/** Put an operation on a machine (or take it off with null). Overloading the machine on any day needs a reason, which is audited. */
export async function allocateMachine(c: Db, x: Ctx, opId: string, machineId: string | null, reason: string) {
  const op = (await c.query("select o.*, j.status jstatus, j.number from wo_operations o join work_orders j on j.id=o.work_order_id where o.id=$1 for update of o", [opId])).rows[0];
  if (!op) throw new UserError("Operation not found.", "notfound");
  if (op.status === "done" || !["released", "in_progress"].includes(op.jstatus)) throw new UserError("Only open operations can be allocated.", "conflict");
  if (op.status === "running") throw new UserError("Pause the operation before moving it to another machine.", "conflict");
  if (op.subcontract) throw new UserError("Subcontracted operations do not run on your machines.");
  if (op.machine_id === machineId) return { machine: null, clashes: [] as string[] };
  let code: string | null = null; let clashes: string[] = [];
  if (machineId) {
    const m = (await c.query("select id, code, work_centre_id, active from machines where id=$1 for update", [machineId])).rows[0];   // serialises planners allocating to the same machine
    if (!m) throw new UserError("Machine not found.", "notfound");
    if (!m.active) throw new UserError(`Machine ${m.code} is out of service.`, "conflict");
    if (m.work_centre_id !== op.work_centre_id) throw new UserError("That machine does not belong to the operation's work centre.");
    code = m.code;
    const b = await basis(c); const w = b.wcs.find((r) => r.id === op.work_centre_id); const today = iso(new Date());
    const ops = b.ops.map((o) => (o.id === opId ? { ...o, machineId } : o)); const me = ops.find((o) => o.id === opId);
    if (me && w) {
      const s = me.start < today ? today : me.start, e = me.end < s ? s : me.end; const days: string[] = []; for (let d = s; d <= e; d = addDays(d, 1)) days.push(d);
      clashes = capacityRow(b.def(w), machineId, days, ops, b.working(w.plant_id), b.ex, today).filter(overloaded).map((r) => r.day);
    }
    if (clashes.length && !reason.trim()) throw new UserError(`${m.code} would be over capacity on ${clashes.slice(0, 5).join(", ")}${clashes.length > 5 ? ` and ${clashes.length - 5} more day(s)` : ""}. Choose another machine, reschedule, or enter a reason to allow it.`, "review");
  }
  await c.query("update wo_operations set machine_id=$2 where id=$1", [opId, machineId]);
  await c.query("insert into schedule_history(company_id,operation_id,old_start,old_end,new_start,new_end,old_machine_id,new_machine_id,reason,changed_by) values ($1,$2,$3,$4,$3,$4,$5,$6,$7,$8)", [x.companyId, opId, op.planned_start, op.planned_end, op.machine_id, machineId, reason || null, x.userId]);
  await audit(c, actor(x), machineId ? "op.allocate" : "op.deallocate", "wo_operation", opId, { job: op.number, machine: code, clashes }, reason || undefined);
  return { machine: code, clashes };
}
export async function saveException(c: Db, x: Ctx, a: { plantId: string; workCentreId?: string | null; machineId?: string | null; from: string; to: string; hours: number; reason: string }) {
  if (!a.reason.trim()) throw new UserError("Say why capacity changes (for example: Diwali holiday, overtime).");
  if (!(a.hours >= 0 && a.hours <= 24)) throw new UserError("Hours must be between 0 and 24.");
  if (a.to < a.from) throw new UserError("The last day cannot be before the first day.");
  if (a.from < iso(new Date())) throw new UserError("Capacity can only be changed from today onwards.");
  const days: string[] = []; for (let d = a.from; d <= a.to; d = addDays(d, 1)) { days.push(d); if (days.length > 92) throw new UserError("Enter at most 92 days at a time."); }
  let wc = a.workCentreId ?? null;
  if (a.machineId) { const m = (await c.query("select work_centre_id from machines where id=$1", [a.machineId])).rows[0]; if (!m) throw new UserError("Machine not found.", "notfound"); if (wc && wc !== m.work_centre_id) throw new UserError("That machine is not in the chosen work centre."); wc = m.work_centre_id; }
  if (wc) { const w = (await c.query("select plant_id from work_centres where id=$1", [wc])).rows[0]; if (!w) throw new UserError("Work centre not found.", "notfound"); if (w.plant_id !== a.plantId) throw new UserError("That work centre is in a different plant."); }
  for (const d of days) await c.query(`insert into capacity_exceptions(company_id,plant_id,work_centre_id,machine_id,day,hours,reason,created_by) values ($1,$2,$3,$4,$5,$6,$7,$8)
    on conflict (company_id,plant_id,work_centre_id,machine_id,day) do update set hours=excluded.hours, reason=excluded.reason, created_by=excluded.created_by, created_at=now()`, [x.companyId, a.plantId, wc, a.machineId ?? null, d, a.hours, a.reason.trim(), x.userId]);
  await audit(c, actor(x), "capacity.exception", "plant", a.plantId, { from: a.from, to: a.to, hours: a.hours, workCentre: wc, machine: a.machineId ?? null }, a.reason);
  await notifyPerm(x.companyId, "plan.run", "Capacity changed", "/app/schedule/capacity", `${a.from} to ${a.to}: ${a.hours} h/day. ${a.reason}`, x.userId);
  return days.length;
}
export async function removeException(c: Db, x: Ctx, id: string) {
  const r = await c.query("delete from capacity_exceptions where id=$1 returning plant_id, day, hours", [id]);
  if (!r.rowCount) throw new UserError("That exception no longer exists.", "notfound");
  await audit(c, actor(x), "capacity.exception_removed", "plant", r.rows[0].plant_id, { day: r.rows[0].day, hours: Number(r.rows[0].hours) });
}
/** Taking a machine out of service also frees its open operations, so none stay planned on a machine that cannot run. */
export async function setMachineActive(c: Db, x: Ctx, machineId: string, active: boolean, reason: string) {
  if (!active && !reason.trim()) throw new UserError("Enter a reason for taking the machine out of service.");
  const m = (await c.query("select code, active from machines where id=$1 for update", [machineId])).rows[0];
  if (!m) throw new UserError("Machine not found.", "notfound");
  if (m.active === active) throw new UserError(`Machine is already ${active ? "in" : "out of"} service.`, "conflict");
  let freed: string[] = [];
  if (!active) {
    if ((await c.query("select 1 from wo_operations where machine_id=$1 and status='running'", [machineId])).rowCount) throw new UserError("An operation is running on this machine. Pause or finish it first.", "conflict");
    const ops = (await c.query("select id from wo_operations where machine_id=$1 and status<>'done'", [machineId])).rows;
    for (const o of ops) await allocateMachine(c, x, o.id, null, `Machine ${m.code} out of service: ${reason}`);
    freed = ops.map((o) => o.id);
  }
  await c.query("update machines set active=$2 where id=$1", [machineId, active]);
  await audit(c, actor(x), active ? "machine.in_service" : "machine.out_of_service", "machine", machineId, { freed: freed.length }, reason || undefined);
  return { code: m.code as string, freed: freed.length };
}
