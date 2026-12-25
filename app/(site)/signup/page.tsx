import Link from "next/link"; import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/auth/Forms"; import { PageHeader } from "@/components/ui/Layout"; import { getAuth } from "@/lib/auth/session";
export const metadata = { title: "Start your free trial" };
export default async function SignUp() { if (await getAuth()) redirect("/app"); return (<div className="mx-auto max-w-xl px-4 py-10"><PageHeader title="Start your 14-day free trial" description="Create your institution’s workspace. No card required." /><div className="rounded-lg border border-line bg-surface p-5 shadow-card"><SignUpForm /></div><p className="mt-4 text-sm text-ink-500">Already have an account? <Link href="/login">Sign in</Link></p></div>); }
