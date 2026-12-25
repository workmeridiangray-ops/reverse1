import { plat } from "@/lib/server/db";
import { requirePlatform } from "@/lib/server/auth";
import { Page, Card, DataTable, Badge, Field, Grid, Hidden, dt } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { openIncident, updateIncident } from "../actions";
import * as fs from "node:fs";
export const metadata = { title: "Incidents & storage" };
export default async function P() {
  await requirePlatform("techops");
  const inc = (await plat("select * from incidents order by (status='resolved'), created_at desc limit 50")).rows;
  const docs = (await plat("select count(*)::int n, coalesce(sum(size_bytes),0)::bigint b from documents").catch(() => ({ rows: [{ n: 0, b: 0 }] }))).rows[0];
  const perCo = (await plat("select c.name, count(d.*)::int n, coalesce(sum(d.size_bytes),0)::bigint b from documents d join companies c on c.id=d.company_id group by c.name order by b desc limit 10").catch(() => ({ rows: [] as any[] }))).rows;
  const dir = process.env.UPLOAD_DIR ?? "./uploads"; let onDisk = 0; try { onDisk = fs.readdirSync(dir).length; } catch {}
  const orphan = onDisk - Number(docs.n);
  const failedMail = (await plat("select count(*)::int n from email_outbox where status='failed'")).rows[0].n;
  const dead = (await plat("select kind, last_error, created_at from jobs where status='dead' order by created_at desc limit 10")).rows;
  return <Page title="Incidents, storage & failures" sub="Operational incidents, upload storage reconciliation and deletion/processing failures.">
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Open an incident"><ActionForm action={openIncident} submit="Open incident" resetOnOk><Grid><Field label="Title" name="title" required /><Field label="Severity" name="severity" required options={[{ value: "minor", label: "Minor" }, { value: "major", label: "Major" }, { value: "critical", label: "Critical" }]} /><Field label="Detail" name="detail" type="textarea" className="sm:col-span-2" /></Grid></ActionForm></Card>
      <Card title="Storage"><p className="text-sm">{docs.n} documents recorded · {(Number(docs.b) / 1e6).toFixed(1)} MB · {onDisk} files on this server’s upload disk{orphan !== 0 ? <span className="text-warn"> · {Math.abs(orphan)} {orphan > 0 ? "file(s) on disk without a record (orphans)" : "record(s) whose file is missing"}</span> : " · in sync"}</p>
        <DataTable rows={perCo} empty="No uploads yet." cols={[{ h: "Business", r: (r: any) => r.name }, { h: "Files", r: (r: any) => r.n, num: true }, { h: "MB", r: (r: any) => (Number(r.b) / 1e6).toFixed(2), num: true }]} /></Card>
    </div>
    <Card title="Incidents" className="mt-4"><DataTable rows={inc} empty="No incidents." cols={[{ h: "Opened", r: (r: any) => dt(r.created_at) }, { h: "Title", r: (r: any) => r.title }, { h: "Severity", r: (r: any) => <Badge s={r.severity === "critical" ? "failed" : r.severity === "major" ? "pending" : "neutral"} label={r.severity} /> }, { h: "Status", r: (r: any) => <Badge s={r.status === "resolved" ? "done" : "open"} label={r.status} /> },
      { h: "Update", r: (r: any) => r.status !== "resolved" ? <ActionForm action={updateIncident} submit="Apply" small secondary><Hidden name="id" value={r.id} /><select name="status" className="input !min-h-[36px] w-36 py-0 text-sm" aria-label="Status" defaultValue={r.status}><option value="open">open</option><option value="monitoring">monitoring</option><option value="resolved">resolved</option></select><Field label="Note" name="detail" /></ActionForm> : null }]} /></Card>
    <Card title="Processing & deletion failures" className="mt-4"><p className="mb-2 text-sm">{failedMail} undeliverable email(s). Dead jobs (retry them under Jobs, webhooks &amp; email):</p><DataTable rows={dead} empty="No dead jobs." cols={[{ h: "Kind", r: (r: any) => r.kind }, { h: "Error", r: (r: any) => <span className="text-xs">{r.last_error}</span> }, { h: "When", r: (r: any) => dt(r.created_at), hideSm: true }]} /></Card></Page>;
}
