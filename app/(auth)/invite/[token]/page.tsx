import type { Metadata } from "next";
import { Logo } from "@/components/shell/Logo";
import { Alert } from "@/components/ui/Layout";
import { hashToken, looksLikeToken } from "@/lib/auth/invitation-token";
import { invitePermitted, THROTTLED_MESSAGE } from "@/lib/auth/invite-throttle";
import { ROLE_LABEL, type Role } from "@/lib/rules/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { AcceptForm } from "./AcceptForm";

export const metadata: Metadata = { title: "Accept invitation" };
export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();
  const throttled = looksLikeToken(token) && !(await invitePermitted(admin));
  const row = looksLikeToken(token) && !throttled ? (await admin.rpc("lookup_invitation", { p_hash: hashToken(token) })).data?.[0] : undefined;
  return (
    <main className="grid min-h-screen place-items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Logo size="lg" /></div>
        <div className="rounded-lg border border-line bg-surface p-8 shadow-raised">
          {throttled ? (
            <Alert tone="warn" title="Please wait a moment">{THROTTLED_MESSAGE}</Alert>
          ) : !row ? (
            <Alert tone="danger" title="This link isn't valid">Check you copied the whole link, or ask your clinic administrator for a new one.</Alert>
          ) : row.state === "expired" ? (
            <Alert tone="warn" title="This invitation has expired">Ask your clinic administrator to send a new one.</Alert>
          ) : row.state !== "pending" ? (
            <Alert tone="warn" title="This invitation has already been used or withdrawn">If you already created your account, sign in instead.</Alert>
          ) : (
            <>
              <h1 className="mb-1 text-heading font-bold">Welcome, {row.full_name}</h1>
              <p className="mb-6 text-ink-700">{row.clinic_name} has invited <strong>{row.email}</strong> as {ROLE_LABEL[row.role as Role].toLowerCase()}. Choose a password to finish.</p>
              <AcceptForm token={token} email={row.email} />
            </>
          )}
        </div>
      </div>
    </main>
  );
}
