-- Invitations, second-factor enforcement, sessions, read-only enforcement for master data,
-- refunds on paid invoices, repeat supplier bills, and moving-average item cost.

-- ---------------------------------------------------------------- second factor enforced in the database
-- Someone with a verified authenticator app gets no workspace data until the session is at level aal2.
create or replace function app.aal_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified')
$$;
create or replace function app.tenant_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.active_tenant_id from public.profiles p
  join public.memberships m on m.user_id = p.user_id and m.tenant_id = p.active_tenant_id and m.active
  join public.tenants t on t.id = m.tenant_id and t.status <> 'cancelled'
  where p.user_id = auth.uid() and app.aal_ok()
$$;
create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid()) and app.aal_ok()
$$;

create or replace function public.my_sessions() returns table (id uuid, created_at timestamptz, last_active timestamptz, user_agent text, ip text, is_current boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, s.updated_at, s.user_agent, host(s.ip),
    s.id::text = (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id')
  from auth.sessions s where s.user_id = auth.uid() order by s.updated_at desc nulls last limit 50
$$;

-- ---------------------------------------------------------------- master data is read-only when the workspace is
-- Documents already check this inside their functions; masters are written directly, so check here.
create or replace function app.guard_writable() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then perform app.require_writable(); end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['customers','suppliers','items','branches','warehouses','tax_codes','accounts','employees'] loop
    execute format('create trigger a_guard_writable before insert or update on public.%I for each row execute function app.guard_writable()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- invitations
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  role public.app_role not null, token_hash text not null unique,
  invited_by uuid, created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days', accepted_at timestamptz, revoked_at timestamptz
);
create unique index invitation_one_open on public.invitations (tenant_id, email) where accepted_at is null and revoked_at is null;
alter table public.invitations enable row level security;
create policy invitations_read on public.invitations for select to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_role('owner')));
grant select (id, tenant_id, email, role, created_at, expires_at, accepted_at, revoked_at) on public.invitations to authenticated;
create trigger audit after insert or update on public.invitations for each row execute function app.audit();

create or replace function app.hash_token(p text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p,''), 'utf8')), 'hex') $$;

-- Returns the secret link token once; only its hash is stored. Re-inviting replaces the earlier link.
create or replace function public.create_invitation(p_email text, p_role public.app_role) returns text
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); e text := lower(trim(p_email)); s text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); used int; cap int;
begin
  perform app.require_role('owner');
  if exists (select 1 from public.memberships m join auth.users u on u.id = m.user_id where m.tenant_id = t and m.active and lower(u.email) = e) then raise exception 'that person is already in this workspace'; end if;
  select count(*) into used from public.memberships where tenant_id = t and active;
  select pl.max_users into cap from public.tenants tn join public.plans pl on pl.code = tn.plan_code where tn.id = t;
  if used >= cap then raise exception 'plan limit: % users; upgrade before inviting more people', cap using errcode = '53400'; end if;
  update public.invitations set revoked_at = now() where tenant_id = t and email = e and accepted_at is null and revoked_at is null;
  insert into public.invitations (tenant_id, email, role, token_hash, invited_by) values (t, e, p_role, app.hash_token(s), auth.uid());
  return s;
end $$;
create or replace function public.revoke_invitation(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner');
  update public.invitations set revoked_at = now() where id = p_id and tenant_id = app.tenant_id() and accepted_at is null and revoked_at is null;
  if not found then raise exception 'invitation is no longer open'; end if;
end $$;
-- What the link shows before anyone signs in: company name, role, and whether it still works. Needs the secret token.
create or replace function public.invitation_info(p_token text) returns table (company text, email text, role public.app_role, state text)
language sql stable security definer set search_path = '' as $$
  select t.name, i.email, i.role, case when i.accepted_at is not null then 'accepted' when i.revoked_at is not null then 'revoked' when i.expires_at < now() then 'expired' else 'open' end
  from public.invitations i join public.tenants t on t.id = i.tenant_id where i.token_hash = app.hash_token(p_token)
$$;
create or replace function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i public.invitations; e text;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if not app.aal_ok() then raise exception 'complete two-step sign-in first' using errcode = '42501'; end if;
  select * into i from public.invitations where token_hash = app.hash_token(p_token) for update;
  if i.id is null then raise exception 'this invitation link is not valid'; end if;
  if i.accepted_at is not null then raise exception 'this invitation was already used'; end if;
  if i.revoked_at is not null then raise exception 'this invitation was withdrawn'; end if;
  if i.expires_at < now() then raise exception 'this invitation has expired; ask for a new one'; end if;
  select lower(email) into e from auth.users where id = auth.uid();
  if e is distinct from i.email then raise exception 'this invitation is for %; sign in with that email', i.email using errcode = '42501'; end if;
  insert into public.memberships (user_id, tenant_id, role) values (auth.uid(), i.tenant_id, i.role)
    on conflict (user_id, tenant_id) do update set role = excluded.role, active = true;
  insert into public.profiles (user_id, active_tenant_id) values (auth.uid(), i.tenant_id) on conflict (user_id) do update set active_tenant_id = i.tenant_id;
  update public.invitations set accepted_at = now() where id = i.id;
  return i.tenant_id;
end $$;

create or replace function public.set_member_role(p_user uuid, p_role public.app_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner');
  if p_user = auth.uid() then raise exception 'you cannot change your own role'; end if;
  update public.memberships set role = p_role where user_id = p_user and tenant_id = app.tenant_id();
  if not found then raise exception 'member not found'; end if;
end $$;

-- ---------------------------------------------------------------- refunds on invoices that are already paid
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  number text not null, invoice_id uuid not null, customer_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  method text not null check (method in ('cash','bank','upi','card','cheque')), reference text, reason text not null,
  created_by uuid, created_at timestamptz not null default now(),
  unique (tenant_id, number), unique (tenant_id, id),
  foreign key (tenant_id, invoice_id) references public.invoices(tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers(tenant_id, id)
);
alter table public.refunds enable row level security;
create policy refunds_read on public.refunds for select to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_role('owner','manager','accountant','viewer','sales')));
grant select on public.refunds to authenticated;
create trigger immutable before update or delete on public.refunds for each row execute function app.immutable();
create trigger audit after insert on public.refunds for each row execute function app.audit();
-- the same invoice line may appear only once per credit note, so a repeated line cannot slip past the quantity check
alter table public.credit_note_lines add constraint credit_note_line_once unique (credit_note_id, invoice_line_id);

-- Refunds whatever part of the credit was already paid, then issues the credit note, in one transaction.
create or replace function public.credit_and_refund(p_invoice uuid, p_lines jsonb, p_reason text, p_restock boolean, p_method text, p_reference text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); inv public.invoices; l jsonb; il public.invoice_lines; net bigint; total bigint := 0; excess bigint; rf uuid;
begin
  perform app.require_role('owner','accountant');
  select * into inv from public.invoices where id = p_invoice and tenant_id = t for update;
  if inv.id is null then raise exception 'invoice not found'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    select * into il from public.invoice_lines where id = (l->>'invoice_line_id')::uuid and invoice_id = inv.id;
    if il.id is null then raise exception 'line does not belong to this invoice'; end if;
    net := app.line_net((l->>'qty')::numeric, il.unit_price_paise, il.discount_bp); total := total + net + app.line_tax(net, il.tax_rate_bp);
  end loop;
  excess := total - (inv.total_paise - inv.paid_paise - inv.credited_paise);
  if excess > 0 then
    if excess > inv.paid_paise then raise exception 'cannot refund more than was paid' using errcode = '23514'; end if;
    insert into public.refunds (tenant_id, number, invoice_id, customer_id, amount_paise, method, reference, reason, created_by)
    values (t, app.next_number(t,'rfnd','RFND'), inv.id, inv.customer_id, excess, p_method, p_reference, trim(p_reason), auth.uid()) returning id into rf;
    update public.invoices set paid_paise = paid_paise - excess, status = 'partially_paid' where id = inv.id;
    perform app.post_journal(t, current_date, 'Customer refund', 'refund', rf, jsonb_build_array(
      jsonb_build_object('key','ar','debit',excess), jsonb_build_object('key','bank','credit',excess)));
  end if;
  return public.create_credit_note(p_invoice, p_lines, p_reason, p_restock);
end $$;

-- ---------------------------------------------------------------- several supplier bills per purchase order
-- Each bill now covers only what was received and not yet billed (previously a second bill re-billed everything).
create or replace function public.post_supplier_bill(p_po uuid, p_supplier_ref text, p_billed_subtotal_paise bigint, p_exception_reason text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); po public.purchase_orders; tn public.tenants; recv bigint; tax bigint; b uuid;
begin
  perform app.require_role('owner','manager','accountant','purchasing');
  select * into po from public.purchase_orders where id = p_po and tenant_id = t for update;
  if po.id is null then raise exception 'purchase order not found'; end if;
  if p_billed_subtotal_paise < 0 then raise exception 'a bill cannot be negative'; end if;
  if length(trim(coalesce(p_supplier_ref,''))) = 0 then raise exception 'enter the supplier invoice number'; end if;
  select * into tn from public.tenants where id = t;
  select coalesce(sum(round((qty_received - qty_billed) * unit_cost_paise)),0), coalesce(sum(round(round((qty_received - qty_billed)*unit_cost_paise) * tax_rate_bp / 10000.0)),0)
    into recv, tax from public.purchase_order_lines where po_id = po.id;
  if exists (select 1 from public.supplier_bills where po_id = po.id and supplier_ref = trim(p_supplier_ref)) then raise exception 'duplicate: this supplier invoice number is already billed on this order' using errcode = '23505'; end if;
  if recv = 0 then raise exception 'nothing has been received against this purchase order that is not billed already'; end if;
  if abs(p_billed_subtotal_paise - recv) > round(recv * tn.bill_tolerance_bp / 10000.0) then
    if p_exception_reason is null or length(trim(p_exception_reason)) < 5 then
      raise exception 'bill % differs from received value % by more than tolerance: an exception reason is required', p_billed_subtotal_paise, recv using errcode = '23514';
    end if;
    if not app.has_role('owner','manager') then raise exception 'only a manager can approve a bill exception' using errcode = '42501'; end if;
  end if;
  tax := round(tax * p_billed_subtotal_paise::numeric / recv)::bigint;
  insert into public.supplier_bills (tenant_id, number, po_id, supplier_ref, subtotal_paise, tax_paise, total_paise, exception_reason, created_by)
  values (t, app.next_number(t,'bill','BILL'), po.id, trim(p_supplier_ref), p_billed_subtotal_paise, tax, p_billed_subtotal_paise + tax, nullif(trim(coalesce(p_exception_reason,'')),''), auth.uid()) returning id into b;
  update public.purchase_order_lines set qty_billed = qty_received where po_id = po.id;
  perform app.post_journal(t, current_date, 'Supplier bill', 'supplier_bill', b, jsonb_build_array(
    jsonb_build_object('key','grni','debit',recv), jsonb_build_object('key','gst_input','debit',tax),
    jsonb_build_object('key','inventory','debit',greatest(p_billed_subtotal_paise - recv,0)), jsonb_build_object('key','inventory','credit',greatest(recv - p_billed_subtotal_paise,0)),
    jsonb_build_object('key','ap','credit',p_billed_subtotal_paise + tax)));
  update public.purchase_orders set status = 'billed' where id = po.id and not exists (select 1 from public.purchase_order_lines where po_id = po.id and qty_received < qty);
  return b;
end $$;

-- ---------------------------------------------------------------- moving-average cost
-- Default: each receipt re-averages the item's cost over stock on hand and in transit. 'standard' keeps the typed cost.
alter table public.tenants add column costing_method text not null default 'moving_average' check (costing_method in ('moving_average','standard'));
grant update (costing_method) on public.tenants to authenticated;

create or replace function app.stock_held(p_tenant uuid, p_item uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(qty) from public.stock_movements where tenant_id = p_tenant and item_id = p_item), 0)
       + coalesce((select sum(l.qty) from public.stock_transfer_lines l join public.stock_transfers t on t.id = l.transfer_id where t.tenant_id = p_tenant and t.status = 'in_transit' and l.item_id = p_item), 0)
$$;
create or replace function app.average_cost() returns trigger language plpgsql security definer set search_path = '' as $$
declare held numeric; old_cost bigint;
begin
  if (select costing_method from public.tenants where id = new.tenant_id) <> 'moving_average' then return null; end if;
  held := greatest(app.stock_held(new.tenant_id, new.item_id) - new.qty, 0);
  select cost_paise into old_cost from public.items where id = new.item_id;
  perform set_config('app.cost_change', 'on', true);
  update public.items set cost_paise = round((held * old_cost + new.qty * new.unit_cost_paise) / (held + new.qty))::bigint where id = new.item_id;
  perform set_config('app.cost_change', 'off', true);
  return null;
end $$;
create trigger average_cost after insert on public.stock_movements for each row when (new.kind = 'receipt') execute function app.average_cost();

-- Changing the cost of something in stock changes what the stock is worth, so it must post a revaluation.
create or replace function app.guard_cost() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.cost_paise is distinct from old.cost_paise and coalesce(current_setting('app.cost_change', true), 'off') <> 'on' and app.stock_held(old.tenant_id, old.id) <> 0 then
    raise exception 'this item is in stock: change its cost with "Revalue stock" so the ledger follows' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger guard_cost before update of cost_paise on public.items for each row execute function app.guard_cost();
create or replace function public.revalue_item(p_item uuid, p_cost_paise bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); it public.items; diff bigint;
begin
  perform app.require_role('owner','accountant');
  if p_cost_paise < 0 then raise exception 'cost cannot be negative'; end if;
  if length(trim(coalesce(p_reason,''))) < 5 then raise exception 'a reason is required to revalue stock'; end if;
  select * into it from public.items where id = p_item and tenant_id = t and kind = 'stock' for update;
  if it.id is null then raise exception 'unknown stock item'; end if;
  diff := round(app.stock_held(t, it.id) * (p_cost_paise - it.cost_paise))::bigint;
  perform set_config('app.cost_change', 'on', true);
  update public.items set cost_paise = p_cost_paise where id = it.id;
  perform set_config('app.cost_change', 'off', true);
  if diff <> 0 then
    perform app.post_journal(t, current_date, 'Revalue ' || it.sku || ': ' || trim(p_reason), 'revaluation', it.id, jsonb_build_array(
      jsonb_build_object('key','inventory','debit',greatest(diff,0),'credit',greatest(-diff,0)),
      jsonb_build_object('key','stock_gain','credit',greatest(diff,0)), jsonb_build_object('key','stock_loss','debit',greatest(-diff,0))));
  end if;
end $$;

-- ---------------------------------------------------------------- grants (repeated in every migration that adds functions)
revoke all on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.apply_provider_event(text,text,uuid,text,text,text), public.api_resolve_key(text),
  public.claim_webhook_deliveries(int), public.record_webhook_result(uuid,boolean,int,text), public.purge_webhook_deliveries() from authenticated;
grant execute on function public.apply_provider_event(text,text,uuid,text,text,text), public.api_resolve_key(text),
  public.claim_webhook_deliveries(int), public.record_webhook_result(uuid,boolean,int,text), public.purge_webhook_deliveries() to service_role;
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.tenant_id(), app.role(), app.has_role(public.app_role[]), app.is_platform_admin() to authenticated;
grant execute on function public.invitation_info(text) to anon;
