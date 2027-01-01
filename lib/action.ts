import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAuth, type TenantAuth, type Auth } from "./auth/session";
import { audit as writeAudit } from "./audit";
import { run, Tx } from "./db";
import { ConflictError, ForbiddenError, friendly, RecordedRefusal, UserError } from "./errors";
import type { Perm } from "./perm";
import type { FormState } from "./form-state";
export type { FormState } from "./form-state";
export interface ActionCtx<T> { a: TenantAuth; tx: Tx; input: T; fd: FormData; audit: (action: string, entity?: string, id?: string, detail?: Record<string, unknown>, reason?: string) => Promise<void> }
export interface ActionResult { message?: string; redirect?: string }
/** FormData → plain object. "" becomes undefined; names ending in [] become arrays. */
export function formObject(fd: FormData): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const k of new Set(fd.keys())) { if (k.startsWith("$ACTION") || k === "_idem") continue; const vals = fd.getAll(k).filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter((v) => v !== ""); o[k.replace(/\[\]$/, "")] = k.endsWith("[]") ? vals : vals.length === 0 ? undefined : vals[vals.length - 1]; }
  return o;
}
function zodFields(err: z.ZodError): Record<string, string> { const f: Record<string, string> = {}; for (const i of err.issues) { const k = i.path.join("."); if (k && !f[k]) f[k] = i.message === "Required" ? "This field is required." : i.message; } return f; }
const isRedirect = (e: unknown) => typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
export function tenantAction<S extends z.ZodTypeAny>(opts: { perm?: Perm[]; schema: S; write?: boolean; handler: (c: ActionCtx<z.infer<S>>) => Promise<ActionResult | void> }) {
  return async (_prev: FormState, fd: FormData): Promise<FormState> => {
    let target: string | undefined;
    try {
      const a = await getAuth();
      if (!a) return { error: "Your session has expired. Sign in again to continue; your entries are still on this page.", nonce: Date.now() };
      if (!a.workspace || !a.membership) return { error: "Choose a workspace first.", nonce: Date.now() };
      const t = a as TenantAuth;
      if (opts.perm?.length && !opts.perm.some((p) => t.membership.permissions.includes(p))) throw new ForbiddenError();
      if (opts.write !== false && t.workspace.mode !== "ok") throw new UserError(t.workspace.mode === "blocked" ? "This workspace is closed." : "This workspace is read-only (subscription needs attention, or it is suspended). Open Billing to restore full access.");
      const parsed = opts.schema.safeParse(formObject(fd));
      if (!parsed.success) return { error: "Please fix the highlighted fields.", fields: zodFields(parsed.error), nonce: Date.now() };
      const idem = fd.get("_idem");
      const ctx = { userId: t.user.id, tenantId: t.workspace.id, campusIds: t.membership.campusIds };
      const res = await run(ctx, async (tx) => {
        if (typeof idem === "string" && idem) { if ((await tx.exec(`insert into idempotency_keys(key, scope) values ($1,'action') on conflict do nothing`, [`${t.workspace.id}:${idem}`])) === 0) return { duplicate: true } as const; }
        const out = await opts.handler({ a: t, tx, input: parsed.data, fd, audit: (action, entity, id, detail, reason) => writeAudit(tx, t.workspace.id, { userId: t.user.id, name: t.user.fullName }, action, entity, id, detail, reason) });
        return { duplicate: false, out } as const;
      }).catch(async (e: unknown) => { if (e instanceof RecordedRefusal) await run(ctx, e.record); throw e; });
      if (res.duplicate) return { ok: true, message: "This was already submitted; no duplicate was created.", nonce: Date.now() };
      target = res.out?.redirect;
      if (!target) { revalidatePath("/app", "layout"); return { ok: true, message: res.out?.message ?? "Saved.", nonce: Date.now() }; }
    } catch (e) { if (isRedirect(e)) throw e; const f = friendly(e); return { error: f.message, fields: f.fields, nonce: Date.now() }; }
    redirect(target);
  };
}
export function platformAction<S extends z.ZodTypeAny>(opts: { roles?: Array<"owner" | "billing" | "support" | "tech">; schema: S; handler: (c: { a: Auth; tx: Tx; input: z.infer<S>; fd: FormData }) => Promise<ActionResult | void> }) {
  return async (_prev: FormState, fd: FormData): Promise<FormState> => {
    let target: string | undefined;
    try {
      const a = await getAuth(); if (!a) return { error: "Your session has expired. Sign in again.", nonce: Date.now() };
      const pr = a.user.platformRole; if (!pr || (pr !== "owner" && opts.roles && !opts.roles.includes(pr as never))) throw new ForbiddenError();
      const parsed = opts.schema.safeParse(formObject(fd)); if (!parsed.success) return { error: "Please fix the highlighted fields.", fields: zodFields(parsed.error), nonce: Date.now() };
      const idem = fd.get("_idem");
      const res = await run({ userId: a.user.id, platform: true }, async (tx) => {
        if (typeof idem === "string" && idem) { if ((await tx.exec(`insert into idempotency_keys(key, scope) values ($1,'platform') on conflict do nothing`, [`platform:${idem}`])) === 0) return { duplicate: true } as const; }
        return { duplicate: false, out: await opts.handler({ a, tx, input: parsed.data, fd }) } as const;
      });
      if (res.duplicate) return { ok: true, message: "Already processed.", nonce: Date.now() };
      target = res.out?.redirect; if (!target) { revalidatePath("/admin", "layout"); return { ok: true, message: res.out?.message ?? "Saved.", nonce: Date.now() }; }
    } catch (e) { if (isRedirect(e)) throw e; const f = friendly(e); return { error: f.message, fields: f.fields, nonce: Date.now() }; }
    redirect(target);
  };
}
export function expectOne(n: number) { if (n !== 1) throw new ConflictError(); }
export const zs = {
  str: (max = 200) => z.string({ required_error: "This field is required." }).trim().min(1, "This field is required.").max(max, `Keep this under ${max} characters.`),
  opt: (max = 2000) => z.string().trim().max(max).optional(),
  email: z.string({ required_error: "Enter an email address." }).trim().toLowerCase().email("Enter a valid email address.").max(200),
  uuid: z.string({ required_error: "Choose an option." }).uuid("Choose an option."), optUuid: z.string().uuid().optional(),
  int: (min = 0, max = 1_000_000) => z.coerce.number({ invalid_type_error: "Enter a whole number." }).int("Enter a whole number.").min(min, `Must be at least ${min}.`).max(max, `Must be at most ${max}.`),
  date: z.string({ required_error: "Choose a date." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date picker (YYYY-MM-DD)."), optDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date picker.").optional(),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM."), version: z.coerce.number().int().min(1),
  money: z.string({ required_error: "Enter an amount." }).transform((s, ctx) => { const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(s.replace(/,/g, "").trim()); if (!m) { ctx.addIssue({ code: "custom", message: "Enter an amount in rupees, up to two decimals (e.g. 12500.00)." }); return z.NEVER; } return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")); }),
  reason: z.string({ required_error: "A reason is required." }).trim().min(5, "Give a reason of at least 5 characters.").max(500),
};
