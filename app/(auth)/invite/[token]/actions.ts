"use server";
import { redirect } from "next/navigation";
import { hashToken, looksLikeToken } from "@/lib/auth/invitation-token";
import { invitePermitted, THROTTLED_MESSAGE } from "@/lib/auth/invite-throttle";
import { validatePassword } from "@/lib/rules/invitations";
import { createAdminClient } from "@/lib/supabase/admin";

export interface AcceptState { error?: string }

export async function acceptInvitation(_prev: AcceptState, form: FormData): Promise<AcceptState> {
  const token = String(form.get("token") ?? "");
  if (!looksLikeToken(token)) return { error: "This invitation link is not valid." };
  const problem = validatePassword(String(form.get("password") ?? ""), String(form.get("confirm") ?? ""));
  if (problem) return { error: problem };
  const hash = hashToken(token);
  const admin = createAdminClient();
  if (!(await invitePermitted(admin))) return { error: THROTTLED_MESSAGE };
  const { data: inv } = await admin.rpc("lookup_invitation", { p_hash: hash });
  const row = inv?.[0];
  if (!row) return { error: "This invitation link is not valid." };
  if (row.state === "expired") return { error: "This invitation has expired. Ask your administrator to send a new one." };
  if (row.state !== "pending") return { error: "This invitation has already been used or withdrawn." };

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: row.email, password: String(form.get("password")), email_confirm: true,
  });
  if (createError || !created.user) {
    return { error: "We couldn't create the account. If you already have one, sign in instead, or ask your administrator." };
  }
  const { error: acceptError } = await admin.rpc("accept_invitation", { p_hash: hash, p_user: created.user.id });
  if (acceptError) {
    await admin.auth.admin.deleteUser(created.user.id); // leave nothing half-made
    return { error: acceptError.message.includes("expired") ? "This invitation has expired." : "This invitation could not be accepted. Ask your administrator." };
  }
  redirect("/login?welcome=1");
}
