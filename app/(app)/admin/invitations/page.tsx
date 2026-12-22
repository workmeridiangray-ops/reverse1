import type { Metadata } from "next";
import { InviteForm } from "@/components/admin/InviteForm";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateTimeText } from "@/components/ui/Format";
import { Alert, Card, PageHeader } from "@/components/ui/Layout";
import { Table, Td, Th } from "@/components/ui/Table";
import { requireRole } from "@/lib/auth/session";
import { invitationState, type InvitationState } from "@/lib/rules/invitations";
import { ROLE_LABEL, type Role } from "@/lib/rules/routing";
import { createClient } from "@/lib/supabase/server";
import { revokeInvitation } from "./actions";

export const metadata: Metadata = { title: "Invitations" };
export const dynamic = "force-dynamic";

const STATE_VISUAL: Record<InvitationState, { label: string; icon: "clock" | "check" | "x" | "alert"; tone: "info" | "ok" | "neutral" | "warn" }> = {
  pending: { label: "Waiting", icon: "clock", tone: "info" },
  accepted: { label: "Accepted", icon: "check", tone: "ok" },
  revoked: { label: "Withdrawn", icon: "x", tone: "neutral" },
  expired: { label: "Expired", icon: "alert", tone: "warn" },
};

export default async function InvitationsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; patient?: string }> }) {
  const session = await requireRole("admin");
  const { ok, error, patient } = await searchParams;
  const supabase = await createClient();
  const [{ data: invites }, { data: pts }] = await Promise.all([
    supabase.from("invitations").select("id, email, full_name, role, status, expires_at, created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("patients").select("id, given_name, family_name, mrn").is("auth_user_id", null).is("archived_at", null).order("family_name").limit(300),
  ]);
  const now = new Date();
  const tz = session.clinic.timezone;
  return (
    <>
      <PageHeader title="Invitations" description="Invite staff or patients. They follow a single-use link and choose their own password." />
      <div className="mb-gutter flex flex-col gap-3">
        {error ? <Alert tone="danger" title="That didn't work">{error}</Alert> : null}
        {ok ? <Alert tone="ok" title={ok} /> : null}
      </div>
      <div className="flex flex-col gap-gutter">
        <Card title="New invitation">
          <InviteForm patients={(pts ?? []).map((p) => ({ id: p.id, name: `${p.given_name} ${p.family_name} (${p.mrn})` }))} presetPatient={patient} />
        </Card>
        <Card title="Sent">
          {(invites ?? []).length === 0 ? <p className="text-ink-500">No invitations yet.</p> : (
            <Table caption="Invitations">
              <thead><tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>Status</Th><Th>Expires</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
              <tbody>
                {(invites ?? []).map((i) => {
                  const st = invitationState({ status: i.status as "pending" | "accepted" | "revoked", expiresAt: i.expires_at }, now);
                  const v = STATE_VISUAL[st];
                  return (
                    <tr key={i.id}>
                      <Td>{i.full_name}</Td><Td className="text-sm">{i.email}</Td><Td>{ROLE_LABEL[i.role as Role]}</Td>
                      <Td><Badge visual={v} size="sm" /></Td>
                      <Td className="text-sm"><DateTimeText at={i.expires_at} timeZone={tz} /></Td>
                      <Td>
                        {st === "pending" ? (
                          <form action={revokeInvitation}>
                            <input type="hidden" name="id" value={i.id} />
                            <Button type="submit" size="sm" variant="ghost">Withdraw<span className="sr-only"> invitation for {i.full_name}</span></Button>
                          </form>
                        ) : null}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
