import type { Metadata } from "next";
import Link from "next/link";
import { EmergencyNotice } from "@/components/messages/EmergencyNotice";
import { NewThreadForm } from "@/components/messages/NewThreadForm";
import { Card, PageHeader } from "@/components/ui/Layout";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "New message" };

export default async function NewMessage() {
  await requireRole("patient");
  return (
    <>
      <PageHeader title="New message" actions={<Link href="/me/messages">Back to messages</Link>} />
      <div className="mb-gutter"><EmergencyNotice /></div>
      <Card title="Write to the clinic"><div className="max-w-prose"><NewThreadForm /></div></Card>
    </>
  );
}
