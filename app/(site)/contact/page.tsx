import { LeadForm } from "@/components/auth/LeadForm";
import { PageHeader } from "@/components/ui/Layout";
import { submitContact } from "@/lib/leads";
export const metadata = { title: "Contact" };
export default function Page() { return (<div className="mx-auto max-w-2xl px-4 py-10"><PageHeader title="Contact" description="We reply within one business day." /><div className="rounded-lg border border-line bg-surface p-5 shadow-card"><LeadForm action={submitContact} kind="contact" /></div></div>); }
