"use server";
import { act, must, num, str } from "@/lib/action";
const run = (ok: string, fn: string, args: Record<string, unknown>, tab: string) => act(`/platform?tab=${tab}`, `/platform?tab=${tab}`, ok, async (sb) => { must(await sb.rpc(fn, args)); });
export async function setStatus(f: FormData) { await run("Workspace status updated", "admin_set_tenant_status", { p_tenant: str(f, "id"), p_status: str(f, "status"), p_note: str(f, "note") }, "accounts"); }
export async function saveCoupon(f: FormData) { await run("Coupon created", "admin_save_coupon", { p_code: str(f, "code"), p_description: str(f, "description"), p_offer: str(f, "offer"), p_plan: str(f, "plan"), p_until: str(f, "until"), p_max: num(f, "max") }, "billing"); }
export async function endCoupon(f: FormData) { await run("Coupon ended", "admin_end_coupon", { p_code: str(f, "code") }, "billing"); }
export async function retryJob(f: FormData) { await run("Queued again", "admin_retry_job", { p_job: str(f, "job"), p_id: str(f, "id") }, "jobs"); }
export async function announce(f: FormData) { await run("Announcement published", "admin_announce", { p_title: str(f, "title"), p_body: str(f, "body"), p_until: `${str(f, "until")}T23:59:59+05:30` }, "comms"); }
export async function endAnnouncement(f: FormData) { await run("Announcement removed", "admin_end_announcement", { p_id: str(f, "id") }, "comms"); }
export async function incident(f: FormData) { await run("Status page updated", "admin_incident", { p_id: str(f, "id") || null, p_title: str(f, "title"), p_status: str(f, "status"), p_message: str(f, "message") }, "comms"); }
export async function handleLead(f: FormData) { await run("Marked as handled", "admin_handle_lead", { p_id: str(f, "id") }, "leads"); }
export async function setStaff(f: FormData) { await run("Platform staff updated", "admin_set_staff", { p_email: str(f, "email"), p_duty: str(f, "duty") }, "staff"); }
export async function publishPolicy(f: FormData) { await run("Policy published", "admin_publish_policy", { p_slug: str(f, "slug"), p_body: str(f, "body"), p_approved_by: str(f, "by") }, "policies"); }
