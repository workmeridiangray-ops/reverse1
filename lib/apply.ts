"use server";
import { z } from "zod"; import { headers } from "next/headers"; import { asSystem, enterTenant } from "./db"; import { formObject, zs } from "./action"; import { friendly, UserError } from "./errors"; import type { FormState } from "./form-state"; import { rateLimit } from "./ratelimit"; import { queueEmail } from "./email";
const ip = async () => ((await headers()).get("x-forwarded-for") ?? "x").split(",")[0]!.trim();
const bad = (fields: Record<string, string>): FormState => ({ error: "Please fix the highlighted fields.", fields, nonce: Date.now() });
const OPEN = "t.status in ('trial','active','past_due')";
/** Public application form. The institution is resolved from its URL slug; nothing else about the tenant is exposed, and every write is rate-limited per address and per email. */
export async function submitApplication(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const r = z.object({ slug: z.string().min(2).max(60), choice: z.string().min(10), name: zs.str(120), email: zs.email, phone: zs.opt(20), dob: zs.optDate, website: z.string().max(0).optional() }).safeParse(formObject(fd));
    if (!r.success) { const f: Record<string, string> = {}; for (const i of r.error.issues) f[i.path.join(".")] ??= i.message === "Required" ? "This field is required." : i.message; if (f.choice) f.choice = "Choose a programme."; return bad(f); }
    const [cycle, programme, ...cat] = r.data.choice.split(":"); const category = decodeURIComponent(cat.join(":")); if (!/^[0-9a-f-]{36}$/.test(cycle ?? "") || !/^[0-9a-f-]{36}$/.test(programme ?? "")) return bad({ choice: "Choose a programme." });
    await rateLimit(`apply:ip:${await ip()}`, 10, 3600, "Too many applications from this address. Please try again later."); await rateLimit(`apply:email:${r.data.email}`, 5, 86400, "You have already submitted several applications today.");
    const out = await asSystem(async (tx) => {
      const t = await tx.maybe<{ id: string; name: string }>(`select t.id, t.name from tenants t where t.slug=$1 and ${OPEN}`, [r.data.slug]); if (!t) throw new UserError("This institution is not accepting applications.");
      await enterTenant(tx, t.id);
      const ok = await tx.maybe("select 1 from seat_matrix m join admission_cycles c on c.id=m.cycle_id where m.cycle_id=$1 and m.programme_id=$2 and m.category=$3 and c.status='open' and current_date between c.opens_on and c.closes_on", [cycle, programme, category]); if (!ok) throw new UserError("Applications for that programme and category are closed.", { choice: "Not open." });
      if (await tx.maybe("select 1 from applications where cycle_id=$1 and programme_id=$2 and applicant_email=$3 and status not in ('withdrawn','rejected','declined')", [cycle, programme, r.data.email])) throw new UserError("An application with this email already exists for this programme.", { email: "Already applied." });
      const a = await tx.one<{ id: string }>("insert into applications(tenant_id, cycle_id, programme_id, category, applicant_name, applicant_email, applicant_phone, dob, status) values ($1,$2,$3,$4,$5,$6,$7,$8,'submitted') returning id", [t.id, cycle, programme, category, r.data.name, r.data.email, r.data.phone ?? null, r.data.dob ?? null]);
      for (const label of ["Identity proof", "Previous marksheet", "Passport photograph"]) await tx.exec("insert into application_documents(tenant_id, application_id, label) values ($1,$2,$3)", [t.id, a.id, label]);
      await tx.exec("insert into audit_log(tenant_id, actor_name, action, entity, entity_id, detail) values ($1,$2,'application.received','application',$3,$4)", [t.id, "Applicant (public form)", a.id, JSON.stringify({ via: "public" })]);
      await queueEmail(tx, { to: r.data.email, subject: `We received your application — ${t.name}`, text: `Dear ${r.data.name},\n\n${t.name} has received your application. The admissions office will contact you about the next steps and any documents required.\n\nReference: ${a.id.slice(0, 8).toUpperCase()}`, tenantId: t.id, template: "application_received" });
      return a.id.slice(0, 8).toUpperCase(); });
    return { ok: true, message: `Application received. Your reference is ${out}. A confirmation email is on its way.`, nonce: Date.now() };
  } catch (e) { const f = friendly(e); return { error: f.message, fields: f.fields, nonce: Date.now() }; }
}
export async function submitEnquiry(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const r = z.object({ slug: z.string().min(2).max(60), name: zs.str(100), email: zs.email, phone: zs.opt(20), message: zs.str(1000), website: z.string().max(0).optional() }).safeParse(formObject(fd));
    if (!r.success) { const f: Record<string, string> = {}; for (const i of r.error.issues) f[i.path.join(".")] ??= i.message === "Required" ? "This field is required." : i.message; return bad(f); }
    await rateLimit(`enq:ip:${await ip()}`, 10, 3600);
    await asSystem(async (tx) => { const t = await tx.maybe<{ id: string }>(`select t.id from tenants t where t.slug=$1 and ${OPEN}`, [r.data.slug]); if (!t) throw new UserError("This institution is not accepting enquiries."); await enterTenant(tx, t.id); await tx.exec("insert into enquiries(tenant_id, name, email, phone, message) values ($1,$2,$3,$4,$5)", [t.id, r.data.name, r.data.email, r.data.phone ?? null, r.data.message]); });
    return { ok: true, message: "Thank you — the admissions office will get back to you.", nonce: Date.now() };
  } catch (e) { const f = friendly(e); return { error: f.message, fields: f.fields, nonce: Date.now() }; }
}
