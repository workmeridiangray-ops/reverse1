"use server";
import { z } from "zod";
import { headers } from "next/headers";
import { asSystem } from "./db";
import { formObject, zs } from "./action";
import { friendly } from "./errors";
import type { FormState } from "./form-state";
import { rateLimit } from "./ratelimit";
async function submit(kind: "demo" | "contact", fd: FormData): Promise<FormState> {
  try {
    const r = z.object({ name: zs.str(100), email: zs.email, phone: zs.opt(20), organisation: zs.opt(150), message: kind === "contact" ? zs.str(2000) : zs.opt(2000), website: z.string().max(0).optional() }).safeParse(formObject(fd));
    if (!r.success) { const fields: Record<string, string> = {}; for (const i of r.error.issues) fields[i.path.join(".")] ??= i.message === "Required" ? "This field is required." : i.message; return { error: "Please fix the highlighted fields.", fields, nonce: Date.now() }; }
    await rateLimit(`lead:${((await headers()).get("x-forwarded-for") ?? "x").split(",")[0]}`, 10, 3600);
    await asSystem((tx) => tx.exec("insert into leads(kind, name, email, phone, organisation, message) values ($1,$2,$3,$4,$5,$6)", [kind, r.data.name, r.data.email, r.data.phone ?? null, r.data.organisation ?? null, r.data.message ?? null]));
    return { ok: true, message: kind === "demo" ? "Thanks — we’ll contact you within one business day to schedule your demo." : "Thanks — we have your message and will reply within one business day.", nonce: Date.now() };
  } catch (e) { const f = friendly(e); return { error: f.message, fields: f.fields, nonce: Date.now() }; }
}
export async function submitDemo(_: FormState, fd: FormData) { return submit("demo", fd); }
export async function submitContact(_: FormState, fd: FormData) { return submit("contact", fd); }
