import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeOrg, makeUser, seedProject, withTenant, withSystem, owner } from './helpers';
import * as integ from '@/lib/domain/integrations';
import * as mig from '@/lib/domain/migration';
import * as bill from '@/lib/domain/billing';
import { scanUpload } from '@/lib/scan';
import { audit } from '@/lib/audit';
import { parseBoqCsv } from '@/lib/rules/boq';
import { parseMoney as M, parseQty as Q } from '@/lib/rules/money';
import crypto from 'node:crypto';

afterAll(async () => { await owner.end(); });
let A: Awaited<ReturnType<typeof makeOrg>>, B: Awaited<ReturnType<typeof makeOrg>>, P: Awaited<ReturnType<typeof seedProject>>, contractId: string;
beforeAll(async () => {
  A = await makeOrg('feat'); B = await makeOrg('featb'); P = await seedProject(A.ctx, 'FEAT-1');
  contractId = await withTenant(A.ctx, async q => (await q.query(`insert into contracts(org_id, project_id, number, title, status, value_paise, advance_recovery_bp, retention_bp, advance_bp) values ($1,$2,'C1','Main','active',500000000,1000,500,1000) returning id`, [A.orgId, P.projectId])).rows[0].id);
});

describe('API keys', () => {
  it('stores only a hash, shows the key once, authenticates, and stops working when revoked', async () => {
    const key = await withTenant(A.ctx, q => integ.createApiKey(q, A.orgId, A.userId, 'Accounting'));
    const row = (await owner.query(`select key_hash, prefix from api_keys where org_id = $1`, [A.orgId])).rows[0];
    expect(row.key_hash).not.toContain(key); expect(key.startsWith(row.prefix)).toBe(true);
    expect((await withSystem(q => integ.authenticateKey(q, key)))?.org_id).toBe(A.orgId);
    expect(await withSystem(q => integ.authenticateKey(q, 'bl_' + 'x'.repeat(30)))).toBeNull();
    await withTenant(A.ctx, q => q.query('update api_keys set revoked_at = now()'));
    expect(await withSystem(q => integ.authenticateKey(q, key))).toBeNull();
    await expect(withTenant(A.ctx, q => integ.createApiKey(q, A.orgId, A.userId, 'x'))).rejects.toThrow(/name/);
  });
  it("another company's manager cannot list this company's keys", async () => {
    const mgr = await makeUser(B.orgId, 'manager');
    expect((await withTenant(mgr.ctx, q => q.query('select * from api_keys'))).rowCount).toBe(0);
  });
});

describe('webhooks', () => {
  it('blocks private targets in production mode and requires https', async () => {
    await expect(integ.assertPublicUrl('http://example.com/x', false)).rejects.toThrow(/https/);
    await expect(integ.assertPublicUrl('https://127.0.0.1/x', false)).rejects.toThrow(/public/);
    await expect(integ.assertPublicUrl('https://10.0.0.5/x', false)).rejects.toThrow(/public/);
    await expect(integ.assertPublicUrl('https://169.254.169.254/latest', false)).rejects.toThrow(/public/);
    await expect(integ.assertPublicUrl('not a url')).rejects.toThrow(/full URL/);
  });
  it('queues a signed delivery when a key event is audited, retries failures, then delivers', async () => {
    const secret = await withTenant(A.ctx, q => integ.addEndpoint(q, A.orgId, A.userId, 'http://127.0.0.1:9/hook', ['invoice.create']));
    await withTenant(A.ctx, async q => { await audit(q, { orgId: A.orgId, actorId: A.userId, action: 'invoice.create', entity: 'invoices', entityId: 'abc', detail: { amount: '100' } }); await audit(q, { orgId: A.orgId, actorId: A.userId, action: 'po.approve' }); });
    const queued = (await owner.query(`select event from webhook_deliveries where org_id = $1`, [A.orgId])).rows; expect(queued.map(r => r.event)).toEqual(['invoice.create']);   // only subscribed events
    const seen: any[] = [];
    const flaky = (async (url: string, init: any) => { seen.push({ url, init }); return seen.length === 1 ? new Response('no', { status: 500 }) : new Response('ok', { status: 200 }); }) as any;
    let r = await withSystem(q => integ.deliverDue(q, flaky)); expect(r).toEqual({ ok: 0, failed: 1 });
    await owner.query(`update webhook_deliveries set last_attempt_at = now() - interval '1 hour'`);
    r = await withSystem(q => integ.deliverDue(q, flaky)); expect(r).toEqual({ ok: 1, failed: 0 });
    const h = seen[1].init.headers; const expected = crypto.createHmac('sha256', secret).update(`${h['X-Buildline-Timestamp']}.${seen[1].init.body}`).digest('hex');
    expect(h['X-Buildline-Signature']).toBe(expected); expect(JSON.parse(seen[1].init.body).data.amount).toBe('100');
    const d = (await owner.query(`select status, attempts from webhook_deliveries`)).rows[0]; expect(d).toMatchObject({ status: 'delivered', attempts: 2 });
  });
  it('gives up after bounded attempts and exposes the failure', async () => {
    await withTenant(A.ctx, q => audit(q, { orgId: A.orgId, actorId: A.userId, action: 'invoice.create', detail: {} }));
    const dead = (async () => new Response('x', { status: 503 })) as any;
    for (let i = 0; i < 7; i++) { await owner.query(`update webhook_deliveries set last_attempt_at = now() - interval '1 day' where status = 'queued'`); await withSystem(q => integ.deliverDue(q, dead)); }
    expect((await owner.query(`select count(*) n from webhook_deliveries where status = 'failed'`)).rows[0].n).toBe('1');
  });
});

describe('malware scan hook', () => {
  it('blocks the EICAR test file and honours fail-closed mode', async () => {
    await expect(scanUpload(Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'))).rejects.toThrow(/malware/);
    await expect(scanUpload(Buffer.from('%PDF-1.4 fine'))).resolves.toBeUndefined();
    process.env.SCAN_REQUIRED = 'true'; await expect(scanUpload(Buffer.from('%PDF'))).rejects.toThrow(/not configured/); delete process.env.SCAN_REQUIRED;
  });
});

describe('opening balances with reconciliation', () => {
  it('rejects bad rows and a mismatched control total, imports a matching one, and later bills continue from it', async () => {
    await expect(withTenant(A.ctx, q => mig.importOpeningBalances(q, A.ctx, contractId, 'code,cumulative_qty\nZZ,5', 0n, 0n))).rejects.toThrow(/unknown BOQ code/);
    await expect(withTenant(A.ctx, q => mig.importOpeningBalances(q, A.ctx, contractId, 'code,cumulative_qty\nA1,2000', 0n, 0n))).rejects.toThrow(/exceeds BOQ/);
    // 300 m3 × ₹5,000 = ₹15,00,000 gross
    await expect(withTenant(A.ctx, q => mig.importOpeningBalances(q, A.ctx, contractId, 'code,cumulative_qty\nA1,300', M('1400000'), 0n))).rejects.toThrow(/Reconciliation failed/);
    expect((await owner.query('select count(*) n from ra_bills where contract_id = $1', [contractId])).rows[0].n).toBe('0');   // nothing partially imported
    const r = await withTenant(A.ctx, q => mig.importOpeningBalances(q, A.ctx, contractId, 'code,cumulative_qty\nA1,300', M('1500000'), M('500000')));
    expect(r).toMatchObject({ rows: 1, grossPaise: M('1500000'), advanceRecoveredPaise: M('150000'), retentionPaise: M('75000') });
    await expect(withTenant(A.ctx, q => mig.importOpeningBalances(q, A.ctx, contractId, 'code,cumulative_qty\nA1,300', M('1500000'), 0n))).rejects.toThrow(/before any bill/);
    // continue billing: 700 left; claiming 800 must fail (cumulative from the opening bill), 100 succeeds with correct cumulative maths
    await withTenant(A.ctx, async q => { for (const [loc, qty] of [['Zone 9', '800']]) await q.query(`insert into measurement_book(org_id, project_id, boq_item_id, location, measured_on, qty, status) values ($1,$2,$3,$4,'2026-03-01',$5,'verified')`, [A.orgId, P.projectId, P.boqId, loc, qty]); });
    await expect(withTenant(A.ctx, q => bill.createBill(q, A.ctx, contractId, '2026-03-31'))).rejects.toThrow(/exceeds BOQ/);
    await withTenant(A.ctx, q => q.query(`update measurement_book set qty = 100`));
    const b = await withTenant(A.ctx, q => bill.createBill(q, A.ctx, contractId, '2026-03-31'));
    expect(b.bill_no).toBe(1); expect(b.prev_certified_gross_paise).toBe(M('1500000').toString());
    const led = await withTenant(A.ctx, q => q.query(`select kind, sum(amount_paise) s from contract_ledger where contract_id = $1 group by kind`, [contractId]));
    expect(Object.fromEntries(led.rows.map(x => [x.kind, x.s]))).toMatchObject({ advance_paid: M('500000').toString(), advance_recovered: M('150000').toString(), retention_held: M('75000').toString() });
  });
});

describe('column mapping, renewal and sample data', () => {
  it('remaps differently-named columns into the agreed format', () => {
    const csv = 'Item No,Work,UOM,Quantity,Unit Price\nA1,Excavation,m3,10,250';
    const r = parseBoqCsv(mig.remapCsv(csv, { code: 'Item No', description: 'Work', unit: 'UOM', qty: 'Quantity', rate: 'Unit Price' }));
    expect(r.errors).toEqual([]); expect(r.rows[0]).toMatchObject({ code: 'A1', qty: Q('10'), ratePaise: M('250') });
    expect(() => mig.remapCsv(csv, { code: 'Nope' })).toThrow(/not found.*Columns found/);
  });
  it('extends a contract only forward and with a reason', async () => {
    await withTenant(A.ctx, q => q.query(`update contracts set end_date = '2026-12-31' where id = $1`, [contractId]));
    await expect(withTenant(A.ctx, q => mig.extendContract(q, A.ctx, contractId, '2026-06-01', 'x y z'))).rejects.toThrow(/later/);
    await expect(withTenant(A.ctx, q => mig.extendContract(q, A.ctx, contractId, '2027-06-30', ''))).rejects.toThrow(/basis/);
    await withTenant(A.ctx, q => mig.extendContract(q, A.ctx, contractId, '2027-06-30', 'Letter CL/9'));
    expect((await owner.query('select end_date::text d from contracts where id = $1', [contractId])).rows[0].d).toBe('2027-06-30');
  });
  it('loads labelled sample data once and removes it cleanly without touching real records', async () => {
    await withTenant(A.ctx, q => mig.loadSampleData(q, A.ctx));
    await expect(withTenant(A.ctx, q => mig.loadSampleData(q, A.ctx))).rejects.toThrow(/already loaded/);
    const names = (await withTenant(A.ctx, q => q.query(`select name from parties`))).rows.map(r => r.name); expect(names.every(n => n.startsWith('[Sample]'))).toBe(true);
    await withTenant(A.ctx, q => mig.removeSampleData(q, A.ctx));
    expect((await withTenant(A.ctx, q => q.query(`select count(*) n from parties`))).rows[0].n).toBe('0');
    expect((await withTenant(A.ctx, q => q.query(`select count(*) n from projects`))).rows[0].n).not.toBe('0');
  });
});
