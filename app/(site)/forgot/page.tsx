import { ForgotForm } from "@/components/auth/Forms"; import { PageHeader } from "@/components/ui/Layout";
export const metadata = { title: "Reset password" };
export default function Forgot() { return (<div className="mx-auto max-w-md px-4 py-10"><PageHeader title="Reset your password" description="Enter your email and we’ll send a link valid for one hour." /><div className="rounded-lg border border-line bg-surface p-5 shadow-card"><ForgotForm /></div></div>); }
