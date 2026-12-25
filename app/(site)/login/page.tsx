import Link from "next/link"; import { redirect } from "next/navigation";
import { ResendForm, SignInForm } from "@/components/auth/Forms"; import { Alert, PageHeader } from "@/components/ui/Layout"; import { getAuth } from "@/lib/auth/session";
export const metadata = { title: "Sign in" }; export const dynamic = "force-dynamic";
const MSG: Record<string, ["info" | "ok" | "warn", string]> = { expired: ["warn", "Your session expired. Sign in again to continue where you left off."], signedout: ["ok", "You have been signed out."], reset: ["ok", "Your password was changed. Sign in with the new password."] };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  const sp = await searchParams; if (await getAuth()) redirect(sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/app");
  const m = sp.reason ? MSG[sp.reason] : undefined;
  return (<div className="mx-auto max-w-md px-4 py-10"><PageHeader title="Sign in" />{m ? <div className="mb-4"><Alert tone={m[0]}>{m[1]}</Alert></div> : null}<div className="rounded-lg border border-line bg-surface p-5 shadow-card"><SignInForm next={sp.next} /></div>
    <p className="mt-4 text-sm"><Link href="/forgot">Forgot your password?</Link> · <Link href="/signup">Create a workspace</Link></p><details className="mt-6 rounded-lg border border-line bg-surface p-4 text-sm"><summary className="cursor-pointer font-semibold">Didn’t get a verification email?</summary><div className="mt-3"><ResendForm /></div></details></div>);
}
