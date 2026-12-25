"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { newInvitationToken } from "@/lib/auth/invitation-token";
import { resolveOrigin } from "@/lib/auth/origin";
import { requireRole } from "@/lib/auth/session";
import { friendlyDbError } from "@/lib/data/errors";
import { validateInvitation } from "@/lib/rules/invitations";
import type { Role } from "@/lib/rules/routing";
import { createClient } from "@/lib/supabase/server";

export interface InviteState { error?: string; link?: string; email?: string }

export async function createInvitation(_prev: InviteState, form: FormData): Promise<InviteState> {
  const session = await requireRole("admin");
  const email = String(form.get("email") ?? "");
  const fullName = String(form.get("full_name") ?? "");
  const role = String(form.get("role") ?? "");
  const patientId = String(form.get("patient_id") ?? "") || null;
  const errors = validateInvitation({ email, fullName, role, patientId });
  const first = errors.email ?? errors.fullName ?? errors.role ?? errors.patient;
  if (first) return { error: first };
  const h = await headers();
  const where = resolveOrigin({ configured: process.env.APP_ORIGIN, host: h.get("host"), proto: h.get("x-forwarded-proto"), production: process.env.NODE_ENV === "production" });
  if (!where.ok) return { error: where.reason }; // checked first so nothing is created that cannot be shared
  const { token, hash } = newInvitationToken();
  const supabase = await createClient();
  const { error } = await supabase.from("invitations").insert({
    clinic_id: session.clinic.id, email: email.trim(), full_name: fullName.trim(), role: role as Role, patient_id: patientId,
    token_hash: hash, created_by: session.userId, expires_at: new Date().toISOString(),
  });
  if (error) return { error: error.message.includes("already has a portal") ? error.message : friendlyDbError(error.message) };
  revalidatePath("/admin/invitations");
  return { link: `${where.origin}/invite/${token}`, email: email.trim().toLowerCase() };
}

export async function revokeInvitation(form: FormData): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("invitations").update({ status: "revoked" }).eq("id", String(form.get("id") ?? ""));
  revalidatePath("/admin/invitations");
  redirect(`/admin/invitations?${error ? "error=" + encodeURIComponent(friendlyDbError(error.message)) : "ok=Invitation+withdrawn"}`);
}
