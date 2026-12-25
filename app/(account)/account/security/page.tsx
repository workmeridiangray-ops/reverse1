import { PasswordForm, TotpSetup } from "@/components/auth/Forms"; import { Card, PageHeader } from "@/components/ui/Layout"; import { requireUser } from "@/lib/auth/session";
export const metadata = { title: "Security" };
export default async function Security() { const a = await requireUser(); return (<><PageHeader title="Security" description={a.user.email} /><div className="space-y-5"><Card title="Password"><PasswordForm /></Card><Card title="Two-factor authentication"><TotpSetup enabled={a.user.totpEnabled} /></Card></div></>); }
