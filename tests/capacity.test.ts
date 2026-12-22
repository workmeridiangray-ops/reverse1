import { beforeAll, describe, expect, it } from "vitest";
import { type World, seedCompany, inCo } from "./helpers";
import * as cap from "@/lib/server/svc/capacity";
import * as prod from "@/lib/server/svc/production";
import { tx } from "@/lib/server/db";
import { capacityRow, hoursOn, overloaded, spread, type CapWc } from "@/lib/domain/capacity";
import { addDays, iso, parse } from "@/lib/domain/dates";

const MF = new Set([1, 2, 3, 4, 5]);
describe("capacity rules", () => {
  const wc: CapWc = { id: "w", plantId: "p", hoursPerDay: 8, machineIds: ["m1", "m2"] };
  const MON = "2027-01-04", SUN = "2027-01-10";
  it("uses the shift calendar, with the most specific exception winning", () => {
    const ex = [{ plantId: "p", workCentreId: null, machineId: null, day: MON, hours: 0 }, { plantId: "p", workCentreId: "w", machineId: null, day: MON, hours: 4 }, { plantId: "p", workCentreId: "w", machineId: "m2", day: MON, hours: 12 }];
    expect(hoursOn(wc, "m1", MON, MF, [])).toBe(8); expect(hoursOn(wc, "m1", SUN, MF, [])).toBe(0);
    expect(hoursOn(wc, "m1", MON, MF, ex)).toBe(4); expect(hoursOn(wc, "m2", MON, MF, ex)).toBe(12);
    expect(capacityRow(wc, null, [MON], [], MF, ex, MON)[0]!.available).toBe(16);
    expect(hoursOn({ ...wc, plantId: "other" }, "m1", MON, MF, ex)).toBe(8);
  });
  it("spreads load over working days, carries overdue work to today, and never hides work on closed days", () => {
    const op = { id: "o", workCentreId: "w", machineId: "m1", start: "2027-01-08", end: "2027-01-11", remainingMin: 960 };   // Fri–Mon
    expect([...spread(op, MON, (d) => MF.has(parse(d).getUTCDay()))]).toEqual([["2027-01-08", 8], ["2027-01-11", 8]]);
    expect([...spread({ ...op, start: "2026-12-01", end: "2026-12-02" }, MON, () => true)]).toEqual([[MON, 16]]);
    const row = capacityRow(wc, "m1", [SUN], [{ ...op, start: SUN, end: SUN }], MF, [], MON); expect(row[0]).toEqual({ day: SUN, available: 0, load: 16 }); expect(overloaded(row[0]!)).toBe(true);
  });
});

let W: World, m1: string, m2: string, other: string; const today = iso(new Date());
const job = (n: number) => inCo(W, async (c) => {
  const w = await prod.createWO(c, W.ctx(), { itemId: W.items.HOUSING!, qty: n, dueDate: addDays(today, 20), plantId: W.plantId }); await prod.releaseWO(c, W.ctx(), w.id);
  const op = (await c.query("select id from wo_operations where work_order_id=$1", [w.id])).rows[0].id as string;
  await c.query("update wo_operations set planned_start=$2, planned_end=$2 where id=$1", [op, today]); return { ...w, op };
});
beforeAll(async () => {
  W = await seedCompany("capacity");
  await inCo(W, async (c) => {
    await c.query("insert into shift_calendar(company_id,plant_id,weekday) values ($1,$2,0),($1,$2,6)", [W.companyId, W.plantId]);   // seven-day week keeps the test independent of today's weekday
    const mk = async (wc: string, code: string) => (await c.query("insert into machines(company_id,work_centre_id,code,name) values ($1,$2,$3,$3) returning id", [W.companyId, wc, code])).rows[0].id;
    m1 = await mk(W.wc, "CNC-1"); m2 = await mk(W.wc, "CNC-2");
    const wc2 = (await c.query("insert into work_centres(company_id,plant_id,code,name) values ($1,$2,'WC2','Assembly') returning id", [W.companyId, W.plantId])).rows[0].id; other = await mk(wc2, "ASM-1");
  });
});
describe("machine allocation", () => {
  it("allocates, needs a reason to overload, and keeps the history", async () => {
    const a = await job(30), b = await job(30);   // 30 + 12×30 min = 6.5 h each, on an 8 h machine
    expect((await inCo(W, (c) => cap.allocateMachine(c, W.ctx(), a.op, m1, ""))).machine).toBe("CNC-1");
    await expect(inCo(W, (c) => cap.allocateMachine(c, W.ctx(), b.op, m1, ""))).rejects.toThrow(/over capacity on/);
    expect((await inCo(W, (c) => cap.allocateMachine(c, W.ctx(), b.op, m1, "Customer priority"))).clashes).toEqual([today]);
    const h = await inCo(W, async (c) => (await c.query("select new_machine_id, reason from schedule_history where operation_id=$1", [b.op])).rows); expect(h).toEqual([{ new_machine_id: m1, reason: "Customer priority" }]);
    const row = (await inCo(W, (c) => cap.capacityBoard(c, today, 7))).centres.find((x) => x.code === "WC1")!;
    expect(row.cells[0]).toEqual({ day: today, available: 16, load: 13 }); expect(row.machines[0]!.cells[0]).toEqual({ day: today, available: 8, load: 13 });
    // one machine runs one operation at a time
    await inCo(W, (c) => prod.opAction(c, W.ctx(), a.op, "start"));
    await expect(inCo(W, (c) => prod.opAction(c, W.ctx(), b.op, "start"))).rejects.toThrow(/CNC-1 is running job/);
    await expect(inCo(W, (c) => cap.allocateMachine(c, W.ctx(), a.op, m2, ""))).rejects.toThrow(/Pause/);
    await expect(inCo(W, (c) => cap.setMachineActive(c, W.ctx(), m1, false, "Spindle"))).rejects.toThrow(/running/);
    await inCo(W, (c) => cap.allocateMachine(c, W.ctx(), b.op, m2, "")); await inCo(W, (c) => prod.opAction(c, W.ctx(), b.op, "start")); await inCo(W, (c) => prod.opAction(c, W.ctx(), b.op, "pause"));
  });
  it("refuses a machine from another work centre in the service and in the database", async () => {
    const j = await job(1);
    await expect(inCo(W, (c) => cap.allocateMachine(c, W.ctx(), j.op, other, ""))).rejects.toThrow(/does not belong/);
    await expect(inCo(W, (c) => c.query("update wo_operations set machine_id=$2 where id=$1", [j.op, other]))).rejects.toThrow(/does not belong/);
  });
  it("taking a machine out of service frees its operations and removes its hours", async () => {
    expect((await inCo(W, (c) => cap.setMachineActive(c, W.ctx(), m2, false, "Spindle failure"))).freed).toBe(1);
    const j = await job(1); await expect(inCo(W, (c) => cap.allocateMachine(c, W.ctx(), j.op, m2, ""))).rejects.toThrow(/out of service/);
    expect((await inCo(W, (c) => cap.capacityBoard(c, today, 1))).centres.find((x) => x.code === "WC1")!.cells[0]!.available).toBe(8);
    await inCo(W, (c) => cap.setMachineActive(c, W.ctx(), m2, true, ""));
  });
});
describe("capacity calendar", () => {
  it("saves a range once per day, updates in place, and shows it on the board", async () => {
    const f = addDays(today, 3), t = addDays(today, 4); const ex = (hours: number) => ({ plantId: W.plantId, from: f, to: t, hours, reason: "Holiday" });
    expect(await inCo(W, (c) => cap.saveException(c, W.ctx(), ex(0)))).toBe(2); await inCo(W, (c) => cap.saveException(c, W.ctx(), ex(5)));
    expect(await inCo(W, async (c) => (await c.query("select count(*)::int n from capacity_exceptions")).rows[0].n)).toBe(2);
    expect((await inCo(W, (c) => cap.capacityBoard(c, f, 1))).centres.find((x) => x.code === "WC1")!.cells[0]!.available).toBe(10);
    await expect(inCo(W, (c) => cap.saveException(c, W.ctx(), { ...ex(0), to: addDays(today, 2) }))).rejects.toThrow(/before the first/);
    await expect(inCo(W, (c) => cap.saveException(c, W.ctx(), { ...ex(0), from: addDays(today, -1) }))).rejects.toThrow(/from today/);
    await expect(inCo(W, (c) => cap.saveException(c, W.ctx(), { ...ex(0), to: addDays(today, 400) }))).rejects.toThrow(/at most 92/);
  });
  it("is invisible to other companies and to members of other plants", async () => {
    const o = await seedCompany("capacity-other"); const n = "select count(*)::int n from capacity_exceptions";
    expect(await inCo(o, async (c) => (await c.query(n)).rows[0].n)).toBe(0);
    await expect(inCo(o, (c) => cap.saveException(c, o.ctx(), { plantId: W.plantId, from: today, to: today, hours: 0, reason: "x" }))).rejects.toThrow();
    expect(await tx(async (c) => (await c.query(n)).rows[0].n, { companyId: W.companyId, plantIds: [o.plantId] })).toBe(0);
  });
});
