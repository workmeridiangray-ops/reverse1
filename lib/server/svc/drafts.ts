import "server-only";
import type { Db } from "../db";
import type { CompanyAuth } from "../auth";
import { rd } from "../read";
import { DRAFT_DAYS, type Draft, type DraftData, type DraftForm } from "@/lib/domain/drafts";
type Who = { companyId: string; userId: string };
/** Row security limits every query here to the signed-in person's own drafts in the current company. */
export async function loadDraft(c: Db, form: DraftForm): Promise<{ data: DraftData; at: Date } | null> {
  const r = (await c.query("select data, updated_at at from form_drafts where form_key=$1 and updated_at > now()-($2||' days')::interval", [form, String(DRAFT_DAYS)])).rows[0]; return r ?? null;
}
export async function storeDraft(c: Db, w: Who, form: DraftForm, data: DraftData) {
  await c.query("insert into form_drafts(company_id,user_id,form_key,data) values ($1,$2,$3,$4) on conflict (company_id,user_id,form_key) do update set data=excluded.data, updated_at=now()", [w.companyId, w.userId, form, JSON.stringify(data)]);
  await c.query("delete from form_drafts where updated_at <= now()-($1||' days')::interval", [String(DRAFT_DAYS)]);
}
export const dropDraft = async (c: Db, form: string) => { await c.query("delete from form_drafts where form_key=$1", [form]); };
/** For pages: the `draft` value to hand to an ActionForm. Support staff get none. */
export async function draftFor(a: CompanyAuth, form: DraftForm): Promise<Draft | undefined> {
  if (a.support) return undefined; const d = await rd(a, (c) => loadDraft(c, form));
  return { form, data: d?.data ?? null, savedAt: d ? d.at.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : null };
}
