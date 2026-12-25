import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { DateTimeText, Money } from "@/components/ui/Format";
import { Alert, Card, EmptyState, PageHeader } from "@/components/ui/Layout";
import { requireRole } from "@/lib/auth/session";
import { decisionBlocker } from "@/lib/rules/refunds";
import { createClient } from "@/lib/supabase/server";
import { decideRefund } from "../actions";

export const metadata: Metadata = { title: "Refund requests" };
export const dynamic = "force-dynamic";

export default async function RefundsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireRole("admin", "receptionist");
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("refunds")
    .select(`id, amount_minor, reason, status, requested_by, requested_at, decided_at, decision_note, invoice_id,
      requester:profiles!refunds_requested_by_clinic_id_fkey(full_name), decider:profiles!refunds_decided_by_clinic_id_fkey(full_name),
      invoice:invoices!refunds_invoice_id_clinic_id_fkey(number, currency), patient:patients!refunds_patient_id_clinic_id_fkey(given_name, family_name)`)
    .order("requested_at", { ascending: false }).limit(100);
  const rows = data ?? [];
  const pending = rows.filter((r) => r.status === "pending");
  const decided = rows.filter((r) => r.status !== "pending");
  const tz = session.clinic.timezone;
  const isAdmin = session.role === "admin";
  return (
    <>
      <PageHeader title="Refund requests" description="Money goes back to a patient only when an administrator other than the person who asked approves it."
        actions={<Link href="/billing">Back to billing</Link>} />
      <div className="mb-gutter flex flex-col gap-3">
        {error ? <Alert tone="danger" title="That didn't work">{error}</Alert> : null}
        {ok ? <Alert tone="ok" title={ok} /> : null}
      </div>
      <div className="flex flex-col gap-gutter">
        <Card title={`Waiting for a decision (${pending.length})`}>
          {pending.length === 0 ? <EmptyState title="Nothing waiting" /> : (
            <ul className="flex flex-col gap-4">
              {pending.map((r) => {
                const blocked = decisionBlocker({ status: "pending", requestedBy: r.requested_by, decider: session.userId, deciderRole: session.role });
                return (
                  <li key={r.id} className="rounded border border-line p-4">
                    <p className="font-bold"><Money minor={Number(r.amount_minor)} currency={r.invoice?.currency ?? session.clinic.currency} /> · <Link href={`/billing/${r.invoice_id}`}>Invoice {r.invoice?.number}</Link> · {r.patient?.given_name} {r.patient?.family_name}</p>
                    <p className="text-sm text-ink-700">Asked by {r.requester?.full_name} · <DateTimeText at={r.requested_at} timeZone={tz} /></p>
                    <p className="mt-2">{r.reason}</p>
                    {isAdmin && !blocked ? (
                      <form action={decideRefund} className="mt-3 flex flex-wrap items-end gap-3">
                        <input type="hidden" name="refund_id" value={r.id} />
                        <TextField label="Note (optional)" name="note" optional maxLength={300} />
                        <Button type="submit" name="decision" value="approved" variant="primary">Approve<span className="sr-only"> refund on invoice {r.invoice?.number}</span></Button>
                        <Button type="submit" name="decision" value="declined" variant="secondary">Decline<span className="sr-only"> refund on invoice {r.invoice?.number}</span></Button>
                      </form>
                    ) : <p className="mt-3 text-sm text-ink-700">{isAdmin ? blocked : "Waiting for an administrator."}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card title="Decided">
          {decided.length === 0 ? <p className="text-ink-500">None yet.</p> : (
            <ul className="flex flex-col gap-2">
              {decided.map((r) => (
                <li key={r.id}>
                  <span className="font-bold capitalize">{r.status}</span> · <Money minor={Number(r.amount_minor)} currency={r.invoice?.currency ?? session.clinic.currency} /> ·{" "}
                  <Link href={`/billing/${r.invoice_id}`}>Invoice {r.invoice?.number}</Link> · {r.patient?.given_name} {r.patient?.family_name}
                  {r.decider ? <> · by {r.decider.full_name}</> : null}
                  {r.decision_note ? <> · {r.decision_note}</> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
