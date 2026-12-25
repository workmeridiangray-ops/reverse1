import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageList, type MessageRow } from "@/components/messages/MessageList";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TextAreaField } from "@/components/ui/Field";
import { Alert, Card, PageHeader } from "@/components/ui/Layout";
import { requireRole } from "@/lib/auth/session";
import { logAccess } from "@/lib/data/audit";
import { CATEGORY_LABEL, type MessageCategory } from "@/lib/rules/messaging";
import { createClient } from "@/lib/supabase/server";
import { setThreadStatus, staffReply } from "../actions";

export const metadata: Metadata = { title: "Conversation" };
export const dynamic = "force-dynamic";

export default async function StaffThread({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireRole("admin", "receptionist", "doctor");
  const { id } = await params;
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("message_threads")
    .select("id, subject, category, status, awaiting, urgent, patient:patients!message_threads_patient_id_clinic_id_fkey(id, given_name, family_name, mrn)").eq("id", id).maybeSingle();
  if (!t) notFound();
  await logAccess(supabase, "message_threads", id);
  const { data: msgs } = await supabase.from("messages")
    .select("id, body, created_at, sender_role, sender:profiles!messages_sender_id_clinic_id_fkey(full_name)").eq("thread_id", id).order("created_at");
  return (
    <>
      <PageHeader title={t.subject} description={<>{t.patient?.given_name} {t.patient?.family_name} · <span className="font-mono">{t.patient?.mrn}</span> · {CATEGORY_LABEL[t.category as MessageCategory]}</>}
        actions={<Link href="/messages">All messages</Link>} />
      <div className="mb-gutter flex flex-col gap-3">
        {t.urgent && t.status === "open" && t.awaiting === "staff" ? (
          <Alert tone="danger" title="This patient may have written about an emergency">
            The wording matched an urgent phrase. Read it first and, if needed, phone the patient. <Badge visual={{ label: "May be urgent", icon: "alert", tone: "critical" }} size="sm" />
          </Alert>
        ) : null}
        {ok ? <Alert tone="ok" title={ok} /> : null}
        {error ? <Alert tone="danger" title="That didn't work">{error}</Alert> : null}
      </div>
      <div className="flex max-w-3xl flex-col gap-gutter">
        <MessageList messages={(msgs ?? []) as MessageRow[]} tz={session.clinic.timezone} viewerIsPatient={false} />
        {t.status === "open" ? (
          <Card title="Reply">
            <form action={staffReply} className="flex flex-col gap-4">
              <input type="hidden" name="thread_id" value={id} />
              <TextAreaField label="Your reply" name="body" rows={4} maxLength={4000} hint="Don't give clinical advice for an emergency. Tell the patient to call emergency services." />
              <div><Button type="submit" variant="primary">Send reply</Button></div>
            </form>
          </Card>
        ) : null}
        <form action={setThreadStatus}>
          <input type="hidden" name="thread_id" value={id} />
          <input type="hidden" name="status" value={t.status === "open" ? "closed" : "open"} />
          <Button type="submit" variant="secondary" size="sm">{t.status === "open" ? "Close conversation" : "Reopen conversation"}</Button>
        </form>
      </div>
    </>
  );
}
