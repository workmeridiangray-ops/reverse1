import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { DateTimeText } from "@/components/ui/Format";
import { Card, EmptyState, PageHeader } from "@/components/ui/Layout";
import { requireRole } from "@/lib/auth/session";
import { CATEGORY_LABEL, describeWait, replyState, REPLY_TARGET_HOURS, sortQueue, type MessageCategory } from "@/lib/rules/messaging";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

export default async function StaffMessages() {
  const session = await requireRole("admin", "receptionist", "doctor");
  const supabase = await createClient();
  const { data } = await supabase.from("message_threads")
    .select("id, category, subject, status, urgent, awaiting, waiting_since, last_message_at, patient:patients!message_threads_patient_id_clinic_id_fkey(given_name, family_name, mrn)")
    .order("last_message_at", { ascending: false }).limit(200);
  const now = new Date();
  const rows = sortQueue((data ?? []).map((t) => ({ ...t, awaiting: t.awaiting as "staff" | "patient", status: t.status as "open" | "closed", lastMessageAt: t.last_message_at, waitingSince: t.waiting_since })), now);
  const lane = session.role === "doctor" ? "Medical questions from patients" : "Appointments, bills and paperwork";
  const tz = session.clinic.timezone;
  return (
    <>
      <PageHeader title="Messages" description={<>{lane}. Reply target: {REPLY_TARGET_HOURS} hours. Patients are told messages are not for emergencies.</>} />
      <Card title={`Conversations (${rows.filter((r) => r.status === "open" && r.awaiting === "staff").length} waiting for you)`}>
        {rows.length === 0 ? <EmptyState title="No messages" /> : (
          <ul className="flex flex-col gap-3">
            {rows.map((t) => {
              const needsStaff = t.status === "open" && t.awaiting === "staff";
              const wait = t.status === "open" && t.awaiting === "staff" ? replyState(t.waiting_since, now) : null;
              return (
                <li key={t.id} className={`rounded border p-3 ${needsStaff && t.urgent ? "border-critical-line bg-critical-bg" : "border-line"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/messages/${t.id}`} className="font-bold">{t.subject}<span className="sr-only"> from {t.patient?.given_name} {t.patient?.family_name}</span></Link>
                    <div className="flex flex-wrap gap-2">
                      {needsStaff && t.urgent ? <Badge visual={{ label: "May be urgent", icon: "alert", tone: "critical" }} size="sm" /> : null}
                      {wait?.state === "overdue" ? <Badge visual={{ label: `Overdue · ${describeWait(wait.hoursWaiting)}`, icon: "clock", tone: "danger" }} size="sm" />
                        : wait?.state === "due_soon" ? <Badge visual={{ label: `Due soon · ${describeWait(wait.hoursWaiting)}`, icon: "clock", tone: "warn" }} size="sm" />
                        : wait ? <Badge visual={{ label: `Waiting ${describeWait(wait.hoursWaiting)}`, icon: "hourglass", tone: "info" }} size="sm" /> : null}
                      {t.status === "closed" ? <Badge visual={{ label: "Closed", icon: "check", tone: "neutral" }} size="sm" />
                        : t.awaiting === "patient" ? <Badge visual={{ label: "Waiting for patient", icon: "user", tone: "neutral" }} size="sm" /> : null}
                    </div>
                  </div>
                  <p className="text-sm text-ink-700">{t.patient?.given_name} {t.patient?.family_name} · <span className="font-mono">{t.patient?.mrn}</span> · {CATEGORY_LABEL[t.category as MessageCategory]} · <DateTimeText at={t.last_message_at} timeZone={tz} /></p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
