import { requireTenant } from "@/lib/auth/session";
import { withTenantSystem } from "@/lib/db";
import { PageHead, Empty } from "@/components/ui";
import { ActionForm, Field } from "@/components/ActionForm";
import { importAttendanceAction, addShiftAction } from "../../extras-actions";
export default async function Roster() {
  const ctx = await requireTenant("hr.view"); const mg = ctx.perms.has("hr.manage") && !ctx.readOnlyReason;
  const d = await withTenantSystem(ctx.tenant.id, async (db) => ({ shifts: (await db.query("select s.*, e.name from shifts s join employees e on e.id=s.employee_id and e.tenant_id=s.tenant_id where s.tenant_id=$1 and s.shift_date >= current_date - 1 order by s.shift_date, e.name limit 100", [ctx.tenant.id])).rows,
    att: (await db.query("select a.*, e.name from attendance_summaries a join employees e on e.id=a.employee_id and e.tenant_id=a.tenant_id where a.tenant_id=$1 order by a.month desc, e.name limit 60", [ctx.tenant.id])).rows, emps: (await db.query("select id, name from employees where tenant_id=$1 and status='active' order by name", [ctx.tenant.id])).rows }));
  return (<><PageHead title="Roster & attendance" crumbs={[["Operations"], ["Roster"]]} sub="Basic shift roster and imported monthly attendance summaries. Payroll is a separate extension." />
    {mg && <div className="grid g2"><div className="card"><h2>Add shift</h2><ActionForm action={addShiftAction} submit="Save shift" resetOnSuccess><Field name="employee_id" label="Employee" type="select">{d.emps.map((e: any) => <option key={e.id} value={e.id}>{e.name}</option>)}</Field><div className="grid g3"><Field name="shift_date" label="Date" type="date" /><Field name="starts" label="Starts" defaultValue="09:00" /><Field name="ends" label="Ends" defaultValue="18:00" /></div></ActionForm></div>
      <div className="card"><h2>Import attendance (CSV)</h2><p className="small muted">Columns: employee_code, month (YYYY-MM), days_present, days_absent, days_leave. Nothing is imported if any row is invalid.</p><ActionForm action={importAttendanceAction} submit="Import" guard={false}><div className="field"><input type="file" name="file" accept=".csv" aria-label="Attendance CSV" required /></div></ActionForm></div></div>}
    <div className="card"><h2>Upcoming shifts</h2>{d.shifts.length === 0 ? <Empty title="No shifts" /> : d.shifts.map((s: any) => <p key={s.id}>{s.shift_date} · {s.name} · {s.starts}–{s.ends}</p>)}</div>
    <div className="card"><h2>Attendance summaries</h2>{d.att.length === 0 ? <p className="muted">None imported.</p> : <table><thead><tr><th>Month</th><th>Employee</th><th className="num">Present</th><th className="num">Absent</th><th className="num">Leave</th></tr></thead><tbody>{d.att.map((a: any) => <tr key={a.employee_id + a.month}><td>{String(a.month).slice(0, 7)}</td><td>{a.name}</td><td className="num">{a.days_present}</td><td className="num">{a.days_absent}</td><td className="num">{a.days_leave}</td></tr>)}</tbody></table>}</div></>);
}
