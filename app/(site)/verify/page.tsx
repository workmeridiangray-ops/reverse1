import Link from "next/link"; import { ResendForm } from "@/components/auth/Forms"; import { buttonClass } from "@/components/ui/Button"; import { Alert, PageHeader } from "@/components/ui/Layout"; import { consumeVerifyToken } from "@/lib/auth/actions";
export const metadata = { title: "Verify email" }; export const dynamic = "force-dynamic";
export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams; const r = token ? await consumeVerifyToken(token) : "invalid";
  return (<div className="mx-auto max-w-xl px-4 py-10">{r === "ok" ? (<><PageHeader title="Email verified" description="Your account is ready." /><Link href="/login" className={buttonClass("primary")}>Sign in</Link></>) : (<><PageHeader title="This link has expired or was already used" /><Alert tone="warn">Request a fresh verification link below.</Alert><div className="mt-4 rounded-lg border border-line bg-surface p-5"><ResendForm /></div></>)}</div>);
}
