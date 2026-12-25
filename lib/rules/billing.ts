import { gst } from "./money";
export const listPrice = (p: { monthMinor: number; yearMinor: number; interval: "month" | "year" }) => (p.interval === "month" ? p.monthMinor : p.yearMinor);
export interface Coupon { percent_off: number | null; amount_off_minor: number | null }
export function applyCoupon(subtotal: number, c: Coupon | null): number { if (!c) return 0; const off = c.percent_off ? Math.floor((subtotal * c.percent_off) / 100) : (c.amount_off_minor ?? 0); return Math.min(subtotal, Math.max(0, off)); }
export function invoiceTotals(subtotal: number, coupon: Coupon | null, gstPct = 18) { const discount = applyCoupon(subtotal, coupon); const tax = gst(subtotal - discount, gstPct); return { subtotal, discount, tax, total: subtotal - discount + tax }; }
/** Upgrade proration: pay the price difference for the unused (whole-day) fraction of the current period. */
export function prorateUpgrade(o: { oldMinor: number; newMinor: number; periodStart: Date; periodEnd: Date; now: Date }): number {
  const day = 86_400_000; const total = Math.max(1, Math.round((o.periodEnd.getTime() - o.periodStart.getTime()) / day));
  const left = Math.min(total, Math.max(0, Math.ceil((o.periodEnd.getTime() - o.now.getTime()) / day))); const diff = o.newMinor - o.oldMinor;
  return diff <= 0 ? 0 : Math.floor((diff * left + total / 2) / total);
}
export interface Limits { students: number; users: number; campuses: number; storage_mb: number }
export function downgradeBlockers(u: Limits, t: Limits): string[] {
  const o: string[] = [];
  if (u.students > t.students) o.push(`Students: ${u.students} in use, ${t.students} allowed. Withdraw, graduate or archive ${u.students - t.students} record(s).`);
  if (u.users > t.users) o.push(`Users: ${u.users} in use, ${t.users} allowed. Suspend or remove ${u.users - t.users} user(s).`);
  if (u.campuses > t.campuses) o.push(`Campuses: ${u.campuses} in use, ${t.campuses} allowed. Deactivate ${u.campuses - t.campuses}.`);
  if (u.storage_mb > t.storage_mb) o.push(`Storage: ${u.storage_mb} MB in use, ${t.storage_mb} MB allowed.`);
  return o;
}
export type SubStatus = "trialing" | "active" | "past_due" | "grace" | "cancelled" | "expired";
export function workspaceMode(o: { tenantStatus: string; subStatus: SubStatus | null; trialEndsAt: Date | null; graceEndsAt: Date | null; now: Date }): "ok" | "readonly" | "blocked" {
  if (o.tenantStatus === "closed") return "blocked"; if (o.tenantStatus === "suspended" || !o.subStatus) return "readonly";
  switch (o.subStatus) { case "active": return "ok"; case "trialing": return o.trialEndsAt && o.trialEndsAt > o.now ? "ok" : "readonly"; case "past_due": case "grace": return o.graceEndsAt && o.graceEndsAt > o.now ? "ok" : "readonly"; default: return "readonly"; }
}
export const addMonths = (d: Date, n: number) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + n); return x; };
export const periodEnd = (start: Date, i: "month" | "year") => addMonths(start, i === "month" ? 1 : 12);
