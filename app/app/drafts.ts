"use server";
import { getAuth } from "@/lib/server/auth";
import { tx } from "@/lib/server/db";
import { validDraft, type DraftData, type DraftForm } from "@/lib/domain/drafts";
import { dropDraft, storeDraft } from "@/lib/server/svc/drafts";
/** Autosave. Returns false instead of throwing or redirecting (even when the sign-in has expired), so a failed draft never takes the form away. */
export async function saveDraftAction(form: DraftForm, data: DraftData | null): Promise<boolean> {
  const a = await getAuth(); if (!a || "expired" in a || !a.company || !a.membership || a.support || (a.user.totpEnabled && !a.session.mfaOk)) return false;
  if (data !== null && !validDraft(form, data)) return false;
  const w = { companyId: a.company.id, userId: a.user.id };
  try { await tx((c) => (data ? storeDraft(c, w, form, data) : dropDraft(c, String(form))), w); return true; } catch (e) { console.error("draft not saved", e); return false; }
}
