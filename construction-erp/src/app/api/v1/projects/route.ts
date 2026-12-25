import { NextResponse } from 'next/server';
import { withSystem, withTenant, many } from '@/lib/db';
import { authenticateKey } from '@/lib/domain/integrations';
export const runtime = 'nodejs'; export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  const key = await withSystem(q => authenticateKey(q, token));
  if (!key) return NextResponse.json({ error: 'Invalid or revoked API key.' }, { status: 401 });
  const rows = await withTenant({ userId: key.created_by ?? '', orgId: key.org_id, role: 'system' }, q => many(q, 'select id, code, name, status, start_date, end_date from projects order by code'));
  return NextResponse.json({ data: rows });
}
