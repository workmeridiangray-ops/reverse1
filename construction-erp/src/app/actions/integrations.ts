'use server';
import type { FormState } from '@/components/ActionForm';
import { run } from '@/lib/session';
import { state, str, idem, guard } from '@/lib/form';
import { createApiKey, addEndpoint } from '@/lib/domain/integrations';
import { audit } from '@/lib/audit';
import { need } from '@/lib/domain/common';

export async function createKeyAction(_: FormState, fd: FormData): Promise<FormState> {
  return guard(async () => { const r = await run({ perm: 'settings:configure', idem: idem(fd) }, ({ ctx, q }) => createApiKey(q, ctx.orgId!, ctx.userId, str(fd, 'name')));
    return r.ok ? { ok: true, message: `Copy this key now — it is shown only once: ${r.data}` } : { error: r.error, code: r.code }; });
}
export async function revokeKeyAction(_: FormState, fd: FormData): Promise<FormState> {
  return state(await run({ perm: 'settings:configure' }, async ({ ctx, q }) => { await q.query('update api_keys set revoked_at = now() where id = $1', [str(fd, 'id')]); await audit(q, { orgId: ctx.orgId, actorId: ctx.userId, role: ctx.role, action: 'apikey.revoke' }); }), { message: 'Key revoked. It stops working immediately.' });
}
export async function addEndpointAction(_: FormState, fd: FormData): Promise<FormState> {
  return guard(async () => { const r = await run({ perm: 'settings:configure', idem: idem(fd) }, ({ ctx, q }) => addEndpoint(q, ctx.orgId!, ctx.userId, str(fd, 'url'), fd.getAll('events').map(String)));
    return r.ok ? { ok: true, message: `Endpoint added. Signing secret (shown once): ${r.data}` } : { error: r.error, code: r.code }; });
}
export async function endpointToggleAction(_: FormState, fd: FormData): Promise<FormState> {
  return state(await run({ perm: 'settings:configure' }, async ({ q }) => { await q.query('update webhook_endpoints set active = not active where id = $1', [str(fd, 'id')]); }), { message: 'Updated.' });
}
export async function retryDeliveryAction(_: FormState, fd: FormData): Promise<FormState> {
  return state(await run({ perm: 'settings:configure' }, async ({ q }) => { const r = await q.query(`update webhook_deliveries set status='queued', attempts=0, last_attempt_at=null where id=$1 and status='failed'`, [str(fd, 'id')]); need(r.rowCount, 'Only failed deliveries can be retried.'); }), { message: 'Re-queued; it will be sent on the next worker cycle.' });
}
