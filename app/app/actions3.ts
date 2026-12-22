"use server";
import { action, str, num } from "@/lib/server/action";
import { UserError } from "@/lib/server/db";
import * as x from "@/lib/server/svc/extras";
import * as put from "@/lib/server/svc/putaway";
import * as cv from "@/lib/server/svc/costversions";
import * as cap from "@/lib/server/svc/capacity";
import { saveView, deleteView } from "@/lib/server/svc/views";
import { approvePOs, bulkMessage } from "@/lib/server/svc/approvals";
import { formatINR, parseRupees } from "@/lib/domain/money";
const need = (fd: FormData, k: string, l: string) => { const v = str(fd, k); if (!v) throw new UserError(`${l} is required.`); return v; };
const pos = (fd: FormData, k: string, l: string) => { const v = num(fd, k); if (!Number.isFinite(v) || v <= 0) throw new UserError(`${l} must be greater than zero.`); return v; };
const opt = (fd: FormData, k: string) => (str(fd, k) === "" ? null : Number(str(fd, k)));
export const createPRAction = action("proc.write", async ({ fd, ctx, c }) => `Request ${await x.createPR(c, ctx, need(fd, "item", "Item"), pos(fd, "qty", "Quantity"), need(fd, "needed", "Needed by"), str(fd, "reason"))} raised.`);
// ---------- saved views and bulk approval ----------
export const saveViewAction = action(null, async ({ fd, ctx, c }) => { await saveView(c, ctx, need(fd, "page", "List"), str(fd, "name"), (k) => str(fd, "f_" + k)); return "View saved."; });
export const deleteViewAction = action(null, async ({ fd, c }) => { await deleteView(c, need(fd, "id", "View")); return "View deleted."; });
export const bulkApproveAction = action("proc.approve", async ({ fd, ctx, c }) => bulkMessage(await approvePOs(c, ctx, fd.getAll("po").map((v) => { const [id = "", version = ""] = String(v).split(":"); if (!/^[0-9a-f-]{36}$/.test(id)) throw new UserError("Invalid selection."); return { id, version: Number(version) }; }))));
export const decidePRAction = action("proc.approve", async ({ fd, ctx, c }) => { const ok = str(fd, "decision") === "approve"; await x.decidePR(c, ctx, need(fd, "id", "Request"), ok, str(fd, "reason")); return ok ? "Approved." : "Rejected."; });
export const openRfqAction = action("proc.write", async ({ fd, ctx, c }) => ({ redirect: "/app/purchasing/rfq/" + (await x.openRfq(c, ctx, need(fd, "id", "Request"))) }));
export const addQuoteAction = action("proc.write", async ({ fd, ctx, c }) => {
  let p: number; try { p = parseRupees(need(fd, "price", "Unit price")); } catch (e: any) { throw new UserError(e.message); }
  await x.addQuote(c, ctx, need(fd, "rfq", "RFQ"), need(fd, "supplier", "Supplier"), p, Math.round(Number(str(fd, "lead") || 0)), str(fd, "note")); return "Quote recorded.";
});
export const awardAction = action("proc.write", async ({ fd, ctx, c }) => { const po = await x.awardRfq(c, ctx, need(fd, "rfq", "RFQ"), need(fd, "quote", "Quote")); return { redirect: "/app/purchasing/" + po.id }; });
export const savePlanAction = action("qa.write", async ({ fd, ctx, c }) => { await x.savePlan(c, ctx, { itemId: need(fd, "item", "Item"), kind: need(fd, "kind", "Inspection type"), characteristic: need(fd, "ch", "Characteristic"), unit: str(fd, "unit"), min: opt(fd, "min"), max: opt(fd, "max") }); return "Plan saved. New inspections of this item will carry these limits."; });
export const amendLineAction = action("sales.write", async ({ fd, ctx, c }) => {
  const r = await x.amendLine(c, ctx, need(fd, "line", "Line"), pos(fd, "qty", "Quantity"), need(fd, "due", "Due date"), str(fd, "reason"));
  return `Order ${r.order} amended.` + (r.jobs.length ? ` Review released jobs: ${r.jobs.map((j) => j.number).join(", ")}.` : "") + (r.reservationTrimmed ? " Stock reservation reduced to the new quantity." : "") + " Run planning again to refresh suggestions.";
});
export const startCountAction = action("inv.adjust", async ({ fd, ctx, c }) => { const n = await x.startCount(c, ctx, need(fd, "loc", "Location"), need(fd, "sheet", "Sheet name")); return `Count sheet created with ${n} lines (system quantities are hidden on the sheet — blind count).`; });
export const saveCountLines = action("inv.post", async ({ fd, c }) => {
  let n = 0; for (const [k, v] of fd.entries()) if (k.startsWith("q_") && String(v).trim() !== "") { const q = Number(v); if (!Number.isFinite(q) || q < 0) throw new UserError("Counted quantities must be zero or more."); await c.query("update stock_counts set counted_qty=$2 where id=$1 and status='pending'", [k.slice(2), q]); n++; }
  return `${n} line(s) saved.`;
});
export const postCountAction = action("inv.adjust", async ({ fd, ctx, c }) => { const r = await x.postCount(c, ctx, need(fd, "sheet", "Sheet"), str(fd, "reason")); return `Posted: ${r.adjusted} of ${r.lines} lines needed an adjustment.`; });
export const closureAction = action("settings", async ({ fd, ctx, c }) => { await x.requestClosure(c, ctx, str(fd, "reason")); return "Closure requested. Download your exports now; our team will contact you to confirm."; });
// ---------- capacity & machine allocation ----------
export const allocateMachineAction = action("prod.write", async ({ fd, ctx, c }) => {
  const r = await cap.allocateMachine(c, ctx, need(fd, "id", "Operation"), str(fd, "machine") || null, str(fd, "reason"));
  return !r.machine ? "Saved." : r.clashes.length ? `On ${r.machine}, over capacity on ${r.clashes.length} day(s) as you allowed.` : `Allocated to ${r.machine}.`;
});
export const saveExceptionAction = action("prod.write", async ({ fd, ctx, c }) => {
  const h = num(fd, "hours"); if (!Number.isFinite(h)) throw new UserError("Enter the hours available (0 for closed).");
  const from = need(fd, "from", "First day"); const n = await cap.saveException(c, ctx, { plantId: need(fd, "plant", "Plant"), workCentreId: str(fd, "wc") || null, machineId: str(fd, "machine") || null, from, to: str(fd, "to") || from, hours: h, reason: str(fd, "reason") });
  return `Capacity set for ${n} day(s).`;
});
export const removeExceptionAction = action("prod.write", async ({ fd, ctx, c }) => { await cap.removeException(c, ctx, need(fd, "id", "Exception")); return "Removed. The normal shift applies again."; });
export const machineServiceAction = action("prod.write", async ({ fd, ctx, c }) => {
  const on = str(fd, "active") === "1"; const r = await cap.setMachineActive(c, ctx, need(fd, "id", "Machine"), on, str(fd, "reason"));
  return on ? `${r.code} is back in service.` : `${r.code} is out of service.${r.freed ? ` ${r.freed} operation(s) need another machine.` : ""}`;
});
// ---------- putaway ----------
export const putawayAction = action("inv.post", async ({ fd, ctx, c }) => {
  const r = await put.putaway(c, ctx, { itemId: need(fd, "item", "Item"), batchId: str(fd, "batch") || null, from: need(fd, "from", "From"), to: need(fd, "to", "Bin"), qty: pos(fd, "qty", "Quantity"), reason: str(fd, "reason"), key: str(fd, "key") || undefined });
  return r.duplicate ? "Already put away. The duplicate was ignored." : `Put away in ${r.to}.`;
});
export const savePutawayRuleAction = action("master.write", async ({ fd, ctx, c }) => { await put.saveRule(c, ctx, { itemId: need(fd, "item", "Item"), locationId: need(fd, "loc", "Bin"), priority: str(fd, "priority") ? num(fd, "priority") : 10, maxQty: str(fd, "max") ? num(fd, "max") : null }); return "Putaway rule saved."; });
export const removePutawayRuleAction = action("master.write", async ({ fd, ctx, c }) => { await put.removeRule(c, ctx, need(fd, "id", "Rule")); return "Rule removed."; });
export const updateLocationAction = action("master.write", async ({ fd, ctx, c }) => { await put.updateLocation(c, ctx, { id: need(fd, "id", "Location"), parentId: str(fd, "parent") || null, isReceiving: fd.get("receiving") === "on", active: fd.get("active") === "on" }); return "Location saved."; });
// ---------- standard-cost versions ----------
export const createCostVersion = action("cost.adjust", async ({ fd, ctx, c }) => ({ redirect: "/app/costing/standards/" + (await cv.createVersion(c, ctx, str(fd, "name"), str(fd, "basis") as "standard" | "average")).id }));
export const recalcCostVersion = action("cost.adjust", async ({ fd, ctx, c }) => `Recalculated ${await cv.recalcVersion(c, ctx, need(fd, "id", "Version"))} items.`);
export const setManualCost = action("cost.adjust", async ({ fd, ctx, c }) => {
  let p: number | null = null; try { if (str(fd, "cost")) p = parseRupees(str(fd, "cost")); } catch (e: any) { throw new UserError(e.message); }
  await cv.setManual(c, ctx, need(fd, "id", "Version"), need(fd, "item", "Item"), p); return p === null ? "Back to the calculated cost." : "Cost set. Items that use it were recalculated.";
});
export const discardCostVersion = action("cost.adjust", async ({ fd, ctx, c }) => { await cv.discardVersion(c, ctx, need(fd, "id", "Version")); return { redirect: "/app/costing/standards" }; });
export const activateCostVersion = action("cost.adjust", async ({ fd, ctx, c }) => { const r = await cv.activateVersion(c, ctx, need(fd, "id", "Version"), str(fd, "reason")); return `${r.number} is now the standard. Made stock was revalued by ${formatINR(r.revaluation)}.`; });
