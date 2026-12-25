import Link from "next/link"; import { Alert, PageHeader } from "@/components/ui/Layout";
export const metadata = { title: "Access denied" };
export default function Denied() { return (<div className="mx-auto max-w-xl px-4 py-16"><PageHeader title="You don’t have access to that" /><Alert tone="warn" title="Your role does not include this area.">If you need it, ask a workspace owner to update your role.</Alert><p className="mt-4"><Link href="/app">Back to my home</Link></p></div>); }
