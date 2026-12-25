/**
 * Refund rules. Pure.
 *
 * A refund is a REVERSING ENTRY, never an edit: the original payment stays as
 * it was. Two people are involved: one asks (administrator or reception), and
 * a DIFFERENT administrator approves or declines. Money is only counted as
 * refunded once approved, but a pending request reserves its amount so the
 * same payment cannot be refunded twice over.
 *
 * PARITY: enforced in the database by app.refund_rules (supabase migration);
 * tests/db/refunds.test.ts holds both sides to the same cases.
 */
import type { Minor } from "./money";

export const MIN_REFUND_REASON = 5;
export const MAX_REFUND_REASON = 300;
export type RefundStatus = "pending" | "approved" | "declined" | "cancelled";

/** What is still refundable on one payment: the payment less everything pending or approved. */
export function refundableMinor(paymentMinor: Minor, reservedMinor: Minor): Minor {
  return Math.max(0, paymentMinor - reservedMinor);
}

export function validateRefund(input: { amountMinor: Minor; refundableMinor: Minor; reason: string }): Partial<Record<"amount" | "reason", string>> {
  const e: Partial<Record<"amount" | "reason", string>> = {};
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) e.amount = "Enter an amount greater than zero.";
  else if (input.amountMinor > input.refundableMinor) e.amount = "That is more than can still be refunded on this payment.";
  const reason = input.reason.trim();
  if (reason.length < MIN_REFUND_REASON) e.reason = "Say why this is being refunded.";
  else if (reason.length > MAX_REFUND_REASON) e.reason = `Keep the reason under ${MAX_REFUND_REASON} characters.`;
  return e;
}

/** Why this person cannot approve or decline this request, or null if they can. */
export function decisionBlocker(args: { status: RefundStatus; requestedBy: string; decider: string; deciderRole: string }): string | null {
  if (args.status !== "pending") return "This request has already been decided.";
  if (args.deciderRole !== "admin") return "Only an administrator can approve or decline a refund.";
  if (args.decider === args.requestedBy) return "A refund must be approved by someone other than the person who asked for it.";
  return null;
}
