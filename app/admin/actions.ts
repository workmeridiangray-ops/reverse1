"use server";
import { revalidatePath } from "next/cache";
import { pubAction, str } from "@/lib/server/action";
import { plat, UserError } from "@/lib/server/db";
import { requirePlatform, revokeUserSessions } from "@/lib/server/auth";
import { auditPlat } from "@/lib/server/audit";
import { retryJob } from "@/lib/server/jobs";
import { processWebhookEvent } from "@/lib/server/billing";
import { sendEmail } from "@/lib/server/mail";
import { parseRupees } from "@/lib/domain/money";

const need = (fd: FormData, k: string, l: string) => { const v = str(fd, k); if (!v) throw new UserError(`${l} is required.`); return v; };
const admin = (roles: string[], fn: (fd: FormData, uid: string) => Promise<string | void>) => pubAction(async (fd) => { const a = await requirePlatform(...roles); const r = await fn(fd, a.user.id); revalidatePath("/admin", "layout"); return r; });

export const setCompanyStatus = admin(["support", "billing"], async (fd, uid) => {
  const st = need(fd, "status", "Status"); if (!["active", "suspended", "trial", "closed"].includes(st)) throw new UserError("Invalid status.");
  const reason = need(fd, "reason", "Reason"); const id = need(fd, "id", "Company");
  await plat("update companies set status=$2 where id=$1", [id, st]);
  await auditPlat({ userId: uid, companyId: id }, "platform.company_status", "company", id, { status: st }, reason); return "Updated.";
});
export const extendTrial = admin(["support", "billing"], async (fd, uid) => {
  const days = Math.round(Number(need(fd, "days", "Days"))); if (!(days > 0 && days <= 60)) throw new UserError("Days must be 1–60.");
  const id = need(fd, "id", "Company"); await plat("update companies set trial_ends_at=greatest(trial_ends_at, now())+($2||' days')::interval, status=case when status in ('suspended','trial') then 'trial' else status end where id=$1", [id, String(days)]);
  await auditPlat({ userId: uid, companyId: id }, "platform.trial_extended", "company", id, { days }, str(fd, "reason") || undefined); return "Trial extended.";
});
export const newPlanVersion = admin(["billing"], async (fd, uid) => {
  const plan = need(fd, "plan", "Plan"); const v = (await plat("select coalesce(max(version),0)+1 v from plan_versions where plan_id=$1", [plan])).rows[0].v;
  const eff = need(fd, "effective", "Effective date"); if (eff < new Date().toISOString().slice(0, 10)) throw new UserError("Effective date cannot be in the past — historic invoices keep their own version.");
  let m: number, y: number; try { m = parseRupees(need(fd, "monthly", "Monthly price")); y = parseRupees(need(fd, "yearly", "Yearly price")); } catch (e: any) { throw new UserError(e.message); }
  await plat("insert into plan_versions(plan_id,version,effective_from,price_monthly_paise,price_yearly_paise,max_users,max_plants,max_items) values ($1,$2,$3,$4,$5,$6,$7,$8)", [plan, v, eff, m, y, Number(need(fd, "users", "Users")), Number(need(fd, "plants", "Plants")), Number(need(fd, "items", "Items"))]);
  await auditPlat({ userId: uid }, "platform.plan_version", "plan", plan, { v, eff }); return `Version ${v} scheduled for ${eff}. Existing invoices are unchanged.`;
});
export const refundInvoice = admin(["billing"], async (fd, uid) => {
  const id = need(fd, "id", "Invoice"); const reason = need(fd, "reason", "Reason"); const amt = parseRupees(need(fd, "amount", "Amount"));
  const inv = (await plat("select * from platform_invoices where id=$1", [id])).rows[0]; if (!inv || inv.status !== "paid") throw new UserError("Only paid invoices can be refunded.");
  const total = Number(inv.amount_paise) + Number(inv.tax_paise); if (amt <= 0 || amt + Number(inv.refunded_paise) > total) throw new UserError("Refund exceeds the amount paid.");
  let providerNote = "Refund recorded. Issue it at the payment provider using the reference shown.";
  const payId = String(inv.reconciliation_ref ?? "").split("/")[1];
  if (process.env.RAZORPAY_KEY_ID && inv.provider === "razorpay" && payId) {
    const res = await fetch(`https://api.razorpay.com/v1/payments/${payId}/refund`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64") }, body: JSON.stringify({ amount: amt, notes: { invoice: inv.number, reason } }) });
    if (!res.ok) throw new UserError(`The payment provider rejected the refund (${res.status}). Nothing was recorded.`, "provider");
    providerNote = "Refund sent to the payment provider and recorded.";
  } else if (inv.provider === "sandbox") providerNote = "Sandbox payment: refund recorded only (no money moved).";
  await plat("update platform_invoices set refunded_paise=refunded_paise+$2, status=case when refunded_paise+$2>=$3 then 'refunded' else status end where id=$1", [id, amt, total]);
  await auditPlat({ userId: uid, companyId: inv.company_id }, "platform.refund", "platform_invoice", id, { amt, providerRef: inv.provider_ref }, reason);
  return providerNote;
});
export const replyTicket = admin(["support"], async (fd, uid) => {
  const t = (await plat("update support_tickets set reply=$2, status='resolved' where id=$1 returning user_id, subject", [need(fd, "id", "Ticket"), need(fd, "reply", "Reply")])).rows[0]; if (!t) throw new UserError("Ticket not found.");
  const u = (await plat("select email from users where id=$1", [t.user_id])).rows[0]; if (u) await sendEmail(u.email, `Re: ${t.subject}`, str(fd, "reply")); await auditPlat({ userId: uid }, "platform.ticket_reply", "support_ticket", str(fd, "id")); return "Reply sent.";
});
export const requestSupportAccess = admin(["support"], async (fd, uid) => {
  const id = need(fd, "company", "Company"); await plat("insert into support_access(company_id,requested_by,reason) values ($1,$2,$3)", [id, uid, need(fd, "reason", "Reason")]);
  await auditPlat({ userId: uid, companyId: id }, "platform.support_access_requested", "company", id); return "Request sent to the company owner for approval.";
});
export const retryJobAction = admin(["techops"], async (fd, uid) => { await retryJob(need(fd, "id", "Job")); await auditPlat({ userId: uid }, "platform.job_retry", "job", str(fd, "id")); return "Re-queued."; });
export const retryWebhook = admin(["techops", "billing"], async (fd, uid) => { await plat("update webhook_events set status='received' where id=$1 and status='failed'", [need(fd, "id", "Event")]); await processWebhookEvent(str(fd, "id")); await auditPlat({ userId: uid }, "platform.webhook_retry", "webhook", str(fd, "id")); return "Reprocessed."; });
export const postAnnouncement = admin(["owner"], async (fd, uid) => { await plat("insert into announcements(title,body) values ($1,$2)", [need(fd, "title", "Title"), need(fd, "body", "Body")]); await auditPlat({ userId: uid }, "platform.announcement"); return "Published on the updates page."; });
export const saveCoupon = admin(["billing"], async (fd, uid) => { const p = Math.round(Number(need(fd, "percent", "Percent"))); if (!(p >= 1 && p <= 100)) throw new UserError("Percent must be 1–100."); await plat("insert into coupons(code,percent_off) values ($1,$2) on conflict (code) do update set percent_off=excluded.percent_off, active=true", [need(fd, "code", "Code").toUpperCase(), p]); await auditPlat({ userId: uid }, "platform.coupon"); return "Saved."; });
export const toggleCoupon = admin(["billing"], async (fd) => { await plat("update coupons set active=not active where id=$1", [need(fd, "id", "Coupon")]); return "Toggled."; });
export const suspendUser = admin(["support", "owner"], async (fd, uid) => { const id = need(fd, "id", "User"); if (id === uid) throw new UserError("You cannot suspend yourself."); const on = str(fd, "on") === "1"; await plat("update users set suspended=$2 where id=$1", [id, on]); if (on) await revokeUserSessions(id); await auditPlat({ userId: uid }, on ? "platform.user_suspended" : "platform.user_restored", "user", id, {}, str(fd, "reason") || undefined); return on ? "User suspended and signed out." : "User restored."; });
export const setPlatformRole = admin(["owner"], async (fd, uid) => {
  const email = need(fd, "email", "Email").toLowerCase(); const role = str(fd, "role") || null; if (role && !["owner", "billing", "support", "techops"].includes(role)) throw new UserError("Invalid role.");
  const r = await plat("update users set platform_role=$2 where lower(email)=$1 returning id", [email, role]); if (!r.rowCount) throw new UserError("No user with that email — they must sign up first.");
  await auditPlat({ userId: uid }, "platform.staff_role", "user", r.rows[0].id, { role }); return "Updated.";
});

export const saveEntitlement = admin(["billing", "owner"], async (fd, uid) => {
  const id = need(fd, "id", "Company"); const n = (k: string) => { const v = Math.round(Number(str(fd, k) || 0)); if (!(v >= 0 && v <= 100000)) throw new UserError("Extra amounts must be between 0 and 100000."); return v; };
  await plat("insert into company_entitlements(company_id,extra_users,extra_plants,extra_items,note,updated_by) values ($1,$2,$3,$4,$5,$6) on conflict (company_id) do update set extra_users=excluded.extra_users, extra_plants=excluded.extra_plants, extra_items=excluded.extra_items, note=excluded.note, updated_by=excluded.updated_by, updated_at=now()", [id, n("users"), n("plants"), n("items"), str(fd, "note") || null, uid]);
  await auditPlat({ userId: uid, companyId: id }, "platform.entitlement", "company", id, { users: n("users"), plants: n("plants"), items: n("items") }, need(fd, "reason", "Reason")); return "Entitlement saved. It adds to the plan limits immediately.";
});
export const grantCredit = admin(["billing", "owner"], async (fd, uid) => {
  let amt: number; try { amt = parseRupees(need(fd, "amount", "Amount")); } catch (e: any) { throw new UserError(e.message); } if (amt <= 0) throw new UserError("Amount must be greater than zero.");
  const id = need(fd, "id", "Company"); await plat("insert into credits(company_id,amount_paise,reason,created_by) values ($1,$2,$3,$4)", [id, amt, need(fd, "reason", "Reason"), uid]);
  await auditPlat({ userId: uid, companyId: id }, "platform.credit", "company", id, { amt }, str(fd, "reason")); return "Credit added. It is applied automatically to the company’s next invoice.";
});
export const openIncident = admin(["techops", "owner"], async (fd, uid) => {
  if (!["minor", "major", "critical"].includes(str(fd, "severity"))) throw new UserError("Choose a severity.");
  await plat("insert into incidents(title,detail,severity,created_by) values ($1,$2,$3,$4)", [need(fd, "title", "Title"), str(fd, "detail") || null, str(fd, "severity"), uid]); await auditPlat({ userId: uid }, "platform.incident_opened", "incident", undefined, { title: str(fd, "title") }); return "Incident opened.";
});
export const updateIncident = admin(["techops", "owner"], async (fd, uid) => {
  const st = need(fd, "status", "Status"); if (!["open", "monitoring", "resolved"].includes(st)) throw new UserError("Invalid status.");
  await plat("update incidents set status=$2, resolved_at=case when $2='resolved' then now() end, detail=coalesce(nullif($3,''), detail) where id=$1", [need(fd, "id", "Incident"), st, str(fd, "detail")]); await auditPlat({ userId: uid }, "platform.incident_" + st, "incident", str(fd, "id")); return "Incident updated.";
});
