import type { Metadata } from "next";
import Link from "next/link";
import { EmergencyNotice } from "@/components/messages/EmergencyNotice";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { DateTimeText } from "@/components/ui/Format";
import { Alert, Card, EmptyState, PageHeader } from "@/components/ui/Layout";
import { requireRole } from "@/lib/auth/session";
import { CATEGORY_LABEL, REPLY_TARGET_HOURS, type MessageCategory } from "@/lib/rules/messaging";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

export default async function MyMessages({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireRole("patient");
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("message_threads").select("id, category, subject, status, awaiting, last_message_at").order("last_message_at", { ascending: false }).limit(50);
  const tz = session.clinic.timezone;
  return (
    <>
      <PageHeader eyebrow={session.clinic.name} title="Messages" description={`Write to the care team. We aim to reply within ${REPLY_TARGET_HOURS} hours.`}
        actions={<ButtonLink href="/me/messages/new" variant="primary" icon="plus">New message</ButtonLink>} />
      <div className="mb-gutter flex flex-col gap-3">
        <EmergencyNotice />
        {ok ? <Alert tone="ok" title={ok} /> : null}
        {error ? <Alert tone="danger" title="That didn't work">{error}</Alert> : null}
      </div>
      <Card title="Your conversations">
        {!data?.length ? <EmptyState title="No messages yet" /> : (
          <ul className="flex flex-col gap-3">
            {data.map((t) => (
              <li key={t.id} className="rounded border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/me/messages/${t.id}`} className="font-bold">{t.subject}</Link>
                  {t.status === "closed" ? <Badge visual={{ label: "Closed", icon: "check", tone: "neutral" }} size="sm" />
                    : t.awaiting === "patient" ? <Badge visual={{ label: "Reply from the clinic", icon: "alert", tone: "info" }} size="sm" />
                    : <Badge visual={{ label: "Waiting for the clinic", icon: "clock", tone: "neutral" }} size="sm" />}
                </div>
                <p className="text-sm text-ink-700">{CATEGORY_LABEL[t.category as MessageCategory]} · last activity <DateTimeText at={t.last_message_at} timeZone={tz} /></p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
