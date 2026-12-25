import { NextResponse } from 'next/server';
import { withSystem, withTenant, many } from '@/lib/db';
import { authenticateKey } from '@/lib/domain/integrations';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
// Read-only, tenant-scoped (row-level security) and column-whitelisted: internal cost budgets are never exposed.
const RES: Record<string, string> = {
  boq: 'select code, description, unit, qty, rate_paise, source from boq_items where project_id = $1 order by code',
  bills: 'select bill_no, period_to, status, submitted_paise, certified_gross_paise, advance_recovery_paise, retention_paise, net_certified_paise from ra_bills where project_id = $1 order by bill_no',
  invoices: 'select number, amount_paise, collected_paise, written_off_paise, status, due_date from invoices where project_id = $1 order by number',
  variations: 'select number, title, cost_delta_paise, time_delta_days, status from variations where project_id = $1 order by number',
  activities: 'select code, name, start_date, finish_date, base_finish, status, planned_qty, done_qty from activities where project_id = $1 order by start_date',
};
export async function GET(req: Request, { params }: { params: Promise<{ id: string; resource: string }> }) {
  const { id, resource } = await params;
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  const key = await withSystem(q => authenticateKey(q, token));
  if (!key) return NextResponse.json({ error: 'Invalid or revoked API key.' }, { status: 401 });
  if (!RES[resource] || !/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const rows = await withTenant({ userId: key.created_by ?? '', orgId: key.org_id, role: 'system' }, async q => {
    const p = await q.query('select 1 from projects where id = $1', [id]); if (!p.rowCount) return null;
    return many(q, RES[resource], [id]);
  });
  return rows ? NextResponse.json({ data: rows }) : NextResponse.json({ error: 'Not found' }, { status: 404 });
}
