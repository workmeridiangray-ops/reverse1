import { type Ctx, type Q, AppError, many, one, audit, need, milli, toNumeric, needReason } from './common';
import { computeBill } from '../rules/billing';
import { parseQty } from '../rules/money';
import { lineAmount, sum } from '../rules/money';

/** Remap an uploaded CSV with arbitrary headers into the agreed BOQ format. `map` gives the file's header for each field. */
export function remapCsv(text: string, map: Partial<Record<'code' | 'description' | 'unit' | 'qty' | 'rate', string>>): string {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) throw new AppError('The file is empty.');
  const split = (l: string) => { const o: string[] = []; let c = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { o.push(c); c = ''; } else c += ch; } o.push(c); return o.map(x => x.trim()); };
  const head = split(lines[0]).map(h => h.toLowerCase());
  const idx = (f: string) => { const name = (map as any)[f]?.trim().toLowerCase() || f; const i = head.indexOf(name); if (i < 0) throw new AppError(`Column "${(map as any)[f] || f}" was not found in the file. Columns found: ${head.join(', ')}.`, 'mapping'); return i; };
  const ix = ['code', 'description', 'unit', 'qty', 'rate'].map(idx);
  const q = (v: string) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return ['code,description,unit,qty,rate', ...lines.slice(1).map(l => { const c = split(l); return ix.map(i => q(c[i] ?? '')).join(','); })].join('\n');
}

export interface OpeningResult { rows: number; grossPaise: bigint; advanceRecoveredPaise: bigint; retentionPaise: bigint; matched: boolean }
/**
 * Opening balances for a project that is already part-billed in another system: cumulative certified quantity per BOQ code.
 * Creates ONE closed "bill 0" so later bills continue from it, posts the recovery/retention ledger, and refuses to commit unless the
 * computed cumulative gross equals the control total the user read from their old system (reconciliation).
 */
export async function importOpeningBalances(q: Q, ctx: Ctx, contractId: string, csv: string, controlGrossPaise: bigint, advancePaidPaise: bigint) {
  const c = await one<any>(q, 'select * from contracts where id = $1 for update', [contractId]); need(c?.status === 'active', 'Activate the contract first.');
  const exists = await one<any>(q, 'select 1 from ra_bills where contract_id = $1', [contractId]); need(!exists, 'Opening balances can only be loaded before any bill exists on this contract.');
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim()); need(lines.length > 1 && lines[0].toLowerCase().replace(/\s/g, '') === 'code,cumulative_qty', 'Header must be exactly: code,cumulative_qty');
  const boq = new Map((await many<any>(q, 'select * from boq_items where project_id = $1', [c.project_id])).map(b => [b.code, b]));
  const errors: string[] = []; const items: { id: string; rate: bigint; boq: bigint; qty: bigint }[] = []; const seen = new Set<string>();
  lines.slice(1).forEach((l, i) => { const [code, qty] = l.split(',').map(s => s.trim()); const row = i + 2;
    try { const b = boq.get(code); if (!b) throw new Error(`unknown BOQ code ${code}`); if (seen.has(code)) throw new Error(`duplicate ${code}`); seen.add(code);
      const m = parseQty(qty); if (m > milli(b.qty)) throw new Error(`${code} cumulative ${qty} exceeds BOQ quantity ${b.qty}`); items.push({ id: b.id, rate: BigInt(b.rate_paise), boq: milli(b.qty), qty: m }); }
    catch (e) { errors.push(`Row ${row}: ${(e as Error).message}`); } });
  if (errors.length) throw new AppError(errors.slice(0, 8).join(' · '), 'rows');
  const calc = computeBill(items.map(i => ({ boqItemId: i.id, ratePaise: i.rate, boqQtyMilli: i.boq, prevCumMilli: 0n, thisMilli: i.qty })), { advanceRecoveryBp: c.advance_recovery_bp, retentionBp: c.retention_bp },
    { cumGrossPaise: 0n, cumAdvanceRecoveredPaise: 0n, cumRetentionPaise: 0n, advancePaidPaise });
  if (calc.cumGrossPaise !== controlGrossPaise) throw new AppError(`Reconciliation failed: the imported quantities value to ${calc.cumGrossPaise / 100n} rupees but your control total is ${controlGrossPaise / 100n}. Nothing was imported.`, 'reconcile');
  const bill = (await one<any>(q, `insert into ra_bills(org_id, project_id, contract_id, bill_no, period_to, status, submitted_paise, certified_gross_paise, advance_recovery_paise, retention_paise, net_certified_paise, certificate_ref, certified_at, certified_by, created_by)
     values ($1,$2,$3,0,current_date,'invoiced',$4,$4,$5,$6,$7,'OPENING BALANCE',now(),$8,$8) returning id`, [ctx.orgId, c.project_id, contractId, calc.cumGrossPaise.toString(), calc.cumAdvanceRecoveryPaise.toString(), calc.cumRetentionPaise.toString(), calc.netPayablePaise.toString(), ctx.userId]))!;
  for (const l of calc.lines) await q.query(`insert into ra_bill_lines(org_id, project_id, bill_id, boq_item_id, rate_paise, prev_cum_qty, this_qty, certified_this_qty, amount_submitted_paise, amount_certified_paise, created_by) values ($1,$2,$3,$4,$5,0,$6,$6,$7,$7,$8)`,
    [ctx.orgId, c.project_id, bill.id, l.boqItemId, l.ratePaise.toString(), toNumeric(l.thisMilli), l.amountCertified.toString(), ctx.userId]);
  const led = (k: string, a: bigint) => a > 0n ? q.query(`insert into contract_ledger(org_id, project_id, contract_id, kind, amount_paise, ref_type, ref_id, note, created_by) values ($1,$2,$3,$4,$5,'opening',$6,'Opening balance',$7)`, [ctx.orgId, c.project_id, contractId, k, a.toString(), bill.id, ctx.userId]) : null;
  await led('advance_paid', advancePaidPaise); await led('advance_recovered', calc.cumAdvanceRecoveryPaise); await led('retention_held', calc.cumRetentionPaise);
  await audit(q, { orgId: ctx.orgId, actorId: ctx.userId, role: ctx.role, action: 'migration.opening_balances', entity: 'ra_bills', entityId: bill.id, detail: { rows: items.length, gross: calc.cumGrossPaise.toString() } });
  return { rows: items.length, grossPaise: calc.cumGrossPaise, advanceRecoveredPaise: calc.cumAdvanceRecoveryPaise, retentionPaise: calc.cumRetentionPaise, matched: true } as OpeningResult;
}

export async function extendContract(q: Q, ctx: Ctx, contractId: string, newEnd: string, reason: string) {
  const c = await one<any>(q, 'select * from contracts where id = $1 for update', [contractId]); need(c?.status === 'active', 'Only an active contract can be extended.');
  needReason(reason, 'the basis for the extension'); need(!c.end_date || newEnd > String(c.end_date).slice(0, 10), 'The new end date must be later than the current one.');
  await q.query('update contracts set end_date = $2 where id = $1', [contractId, newEnd]);
  await audit(q, { orgId: ctx.orgId, actorId: ctx.userId, role: ctx.role, action: 'contract.renewal', entity: 'contracts', entityId: contractId, detail: { from: c.end_date, to: newEnd, reason } });
}

const SAMPLE_NAMES = ['[Sample] Skyline Developers', '[Sample] Apex Cement Traders', '[Sample] Rapid Civil Works'];
export async function loadSampleData(q: Q, ctx: Ctx) {
  const ex = await one<any>(q, `select 1 from parties where name = $1`, [SAMPLE_NAMES[0]]); need(!ex, 'Sample data is already loaded.');
  const p = await many<any>(q, `insert into parties(org_id, kind, name, created_by) values ($1,'client',$2,$5),($1,'supplier',$3,$5),($1,'subcontractor',$4,$5) returning id, kind`, [ctx.orgId, ...SAMPLE_NAMES, ctx.userId]);
  const opp = (await one<any>(q, `insert into opportunities(org_id, name, client_party_id, notes, created_by) values ($1,'[Sample] Community Centre',$2,'Sample tender — safe to delete',$3) returning id`, [ctx.orgId, p.find(x => x.kind === 'client').id, ctx.userId]))!;
  const rev = (await one<any>(q, `insert into estimate_revisions(org_id, opportunity_id, rev_no, created_by) values ($1,$2,1,$3) returning id`, [ctx.orgId, opp.id, ctx.userId]))!;
  for (const [c, d, u, qty, rate] of [['S1', 'Site clearance', 'sqm', '800', '45'], ['S2', 'Excavation', 'm3', '350', '320'], ['S3', 'PCC M15', 'm3', '40', '5200']])
    await q.query(`insert into estimate_items(org_id, revision_id, code, description, unit, qty, qty_source, rate_paise, rate_source, created_by) values ($1,$2,$3,$4,$5,$6,'sample',$7,'sample',$8)`, [ctx.orgId, rev.id, c, d, u, qty, String(BigInt(rate) * 100n), ctx.userId]);
  await q.query(`update orgs set sample_data = true where id = $1`, [ctx.orgId]);
  await audit(q, { orgId: ctx.orgId, actorId: ctx.userId, role: ctx.role, action: 'sample.load' });
}
/** Removes only what the sample loader created, and only while nothing real depends on it. */
export async function removeSampleData(q: Q, ctx: Ctx) {
  const opp = await one<any>(q, `select * from opportunities where name = '[Sample] Community Centre'`);
  need(!opp?.project_id, 'The sample tender was awarded to a project, so it cannot be removed automatically.');
  if (opp) { await q.query('delete from estimate_items where revision_id in (select id from estimate_revisions where opportunity_id = $1)', [opp.id]); await q.query('delete from estimate_revisions where opportunity_id = $1', [opp.id]); await q.query('delete from opportunities where id = $1', [opp.id]); }
  await q.query(`delete from parties p where p.name = any($1) and not exists (select 1 from purchase_orders x where x.supplier_id = p.id) and not exists (select 1 from work_orders w where w.subcontractor_id = p.id) and not exists (select 1 from projects pr where pr.client_party_id = p.id)`, [SAMPLE_NAMES]);
  await q.query(`update orgs set sample_data = false where id = $1`, [ctx.orgId]);
  await audit(q, { orgId: ctx.orgId, actorId: ctx.userId, role: ctx.role, action: 'sample.remove' });
}
