import { notFound } from "next/navigation";
import { Alert, PageHeader } from "@/components/ui/Layout";
const D: Record<string, { title: string; s: Array<[string, string]> }> = {
  terms: { title: "Terms of service", s: [["Service", "CampusRun provides a hosted college and university ERP under the subscription described on the pricing page."], ["Your data", "You own the data you load; we process it only to provide the service."], ["Suspension", "A workspace may be suspended for non-payment or breach; data remains exportable during the closure period."]] },
  privacy: { title: "Privacy policy", s: [["Roles", "The institution is controller of the student and staff data it loads; CampusRun is processor."], ["Retention", "On closure the owner can export all data; deletion follows the agreed retention period."], ["Security", "Tenant isolation is enforced in the database; passwords are hashed; sessions are revocable; sensitive actions are audited."]] },
  security: { title: "Security overview", s: [["Isolation", "Every tenant table is protected by forced row-level security."], ["Access", "Server-side authorisation on every action, optional two-factor sign-in, session revocation."], ["Files", "Uploads are type- and size-restricted, stored outside the web root and served after an authorisation check."]] },
};
export default async function Legal({ params }: { params: Promise<{ slug: string }> }) {
  const d = D[(await params).slug]; if (!d) notFound();
  return (<div className="mx-auto max-w-3xl px-4 py-10"><PageHeader title={d.title} /><Alert tone="warn" title="Draft pending legal approval">This text is a working summary and must be reviewed and approved by the operator’s counsel before launch.</Alert>{d.s.map(([h, t]) => (<section key={h} className="mt-5"><h2 className="text-title font-semibold">{h}</h2><p className="mt-1 text-ink-700">{t}</p></section>))}</div>);
}
