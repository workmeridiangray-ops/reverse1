/**
 * Staff and patient invitations. Pure.
 *
 * An administrator invites someone by email and role. The invitee follows a
 * single-use link that expires, chooses a password, and the account is created.
 * The link's secret is shown once and only its hash is stored.
 */
import { isRole, type Role } from "./routing";

export const INVITATION_TTL_DAYS = 7;
export const MIN_PASSWORD_LENGTH = 12;
export type InvitationStatus = "pending" | "accepted" | "revoked";
export type InvitationState = "pending" | "accepted" | "revoked" | "expired";

export function canInvite(role: Role): boolean {
  return role === "admin";
}

export function invitationState(inv: { status: InvitationStatus; expiresAt: Date | string }, now: Date): InvitationState {
  if (inv.status !== "pending") return inv.status;
  return new Date(inv.expiresAt).getTime() <= now.getTime() ? "expired" : "pending";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateInvitation(input: { email: string; fullName: string; role: string; patientId: string | null }):
  Partial<Record<"email" | "fullName" | "role" | "patient", string>> {
  const e: Partial<Record<"email" | "fullName" | "role" | "patient", string>> = {};
  const email = input.email.trim();
  if (!EMAIL.test(email) || email.length > 254) e.email = "Enter a valid email address.";
  const name = input.fullName.trim();
  if (!name) e.fullName = "Enter their full name.";
  else if (name.length > 200) e.fullName = "Keep the name under 200 characters.";
  if (!isRole(input.role)) e.role = "Choose a role.";
  else if (input.role === "patient" && !input.patientId) e.patient = "Choose which patient record this account is for.";
  else if (input.role !== "patient" && input.patientId) e.patient = "Only patient accounts are linked to a patient record.";
  return e;
}

export function validatePassword(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > 200) return "That password is too long.";
  if (password !== confirm) return "The two passwords don't match.";
  if (/^(.)\1+$/.test(password)) return "Choose a password that isn't one repeated character.";
  return null;
}
