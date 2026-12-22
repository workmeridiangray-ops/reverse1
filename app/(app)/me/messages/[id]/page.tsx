import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmergencyNotice } from "@/components/messages/EmergencyNotice";
import { MessageList, type MessageRow } from "@/components/messages/MessageList";
import { Button } from "@/components/ui/Button";
import { TextAreaField } from "@/components/ui/Field";
import { Alert, Card, PageHeader } from "@/components/ui/Layout";
import { requireRole } from "@/lib/auth/session";
import { CATEGORY_HANDLED_BY, type MessageCategory } from "@/lib/rules/messaging";
import { createClient } from "@/lib/supabase/server";
import { patientClose, patientReply } from "../actions";

export const metadata: Metadata = { title: "Conversation" };
export const dynamic = "force-dynamic";

export default async function MyThread({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireRole("patient");
  const { id } = await params;
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("message_threads").select("id, subject, category, status").eq("id", id).maybeSingle();
  if (!t) notFound();
  const { data: msgs } = await supabase.from("messages")
    .select("id, body, created_at, sender_role, sender:profiles!messages_sender_id_clinic_id_fkey(full_name)").eq("thread_id", id).order("created_at");
  return (
    <>
      <PageHeader title={t.subject} description={`To: ${CATEGORY_HANDLED_BY[t.category as MessageCategory]}`} actions={<Link href="/me/messages">All messages</Link>} />
      <div className="mb-gutter flex flex-col gap-3">
        <EmergencyNotice />
        {ok ? <Alert tone="ok" title={ok} /> : null}
        {error ? <Alert tone="danger" title="That didn't work">{error}</Alert> : null}
      </div>
      <div className="flex max-w-3xl flex-col gap-gutter">
        <MessageList messages={(msgs ?? []) as MessageRow[]} tz={session.clinic.timezone} viewerIsPatient />
        {t.status === "open" ? (
          <Card title="Add to this conversation">
            <form action={patientReply} className="flex flex-col gap-4">
              <input type="hidden" name="thread_id" value={id} />
              <TextAreaField label="Your message" name="body" rows={4} maxLength={4000} />
              <div className="flex flex-wrap gap-3">
                <Button type="submit" variant="primary">Send</Button>
              </div>
            </form>
            <form action={patientClose} className="mt-4 border-t border-line pt-4">
              <input type="hidden" name="thread_id" value={id} />
              <Button type="submit" variant="ghost" size="sm">Close this conversation</Button>
            </form>
          </Card>
        ) : <Alert tone="info" title="This conversation is closed">Start a new message if you need anything else.</Alert>}
      </div>
    </>
  );
}
