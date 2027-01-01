import { CalendarList, NoticeList } from "@/components/notices/Lists"; import { Card, PageHeader } from "@/components/ui/Layout"; import { dbCtx } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { portalAuth } from "@/lib/portal"; import { calendar, studentNotices } from "@/lib/notices";
export const metadata = { title: "Notices & calendar" }; export const dynamic = "force-dynamic";
export default async function PortalNotices() {
  const { a, studentId } = await portalAuth(); const d = await run(dbCtx(a), async (tx) => ({ notices: await studentNotices(tx, a.user.id, studentId), events: await calendar(tx, "students") }));
  return (<><PageHeader title="Notices & calendar" /><div className="grid gap-5 lg:grid-cols-2"><Card title="Notices"><NoticeList items={d.notices} /></Card><Card title="Academic calendar"><CalendarList items={d.events} /></Card></div></>);
}
