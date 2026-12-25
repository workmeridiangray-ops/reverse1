-- Enquiries, versioned quotations, order amendments, manual purchase requests, supplier quotes (RFQ),
-- supplier acknowledgement and returns, bins, pick & pack, stock counts, alternate units.

-- ---------------------------------------------------------------- enquiries
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  number text not null, customer_id uuid, contact_name text not null check (length(trim(contact_name)) >= 2), contact text not null default '',
  details text not null check (length(trim(details)) >= 3 and length(details) <= 2000),
  status text not null default 'open' check (status in ('open','quoted','won','lost')), lost_reason text,
  created_by uuid, created_at timestamptz not null default now(),
  unique (tenant_id, number), unique (tenant_id, id), foreign key (tenant_id, customer_id) references public.customers(tenant_id, id)
);
create or replace function public.create_enquiry(p_name text, p_contact text, p_details text, p_customer uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); new_id uuid;
begin
  perform app.require_role('owner','manager','sales');
  insert into public.enquiries (tenant_id, number, customer_id, contact_name, contact, details, created_by)
  values (t, app.next_number(t,'enq','ENQ'), p_customer, trim(p_name), coalesce(p_contact,''), trim(p_details), auth.uid()) returning enquiries.id into new_id;
  return new_id;
end $$;
create or replace function public.close_enquiry(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','sales');
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'say why the enquiry was lost'; end if;
  update public.enquiries set status = 'lost', lost_reason = trim(p_reason) where id = p_id and tenant_id = app.tenant_id() and status in ('open','quoted');
  if not found then raise exception 'enquiry is already closed'; end if;
end $$;

-- ---------------------------------------------------------------- quotations (each revision is its own frozen version)
create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  number text not null, version int not null default 1, customer_id uuid not null, warehouse_id uuid not null, enquiry_id uuid,
  status text not null default 'draft' check (status in ('draft','sent','accepted','rejected','superseded')),
  valid_until date not null, notes text not null default '', reject_reason text, order_id uuid,
  created_by uuid, created_at timestamptz not null default now(), decided_at timestamptz,
  unique (tenant_id, number, version), unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers(tenant_id, id),
  foreign key (tenant_id, warehouse_id) references public.warehouses(tenant_id, id),
  foreign key (tenant_id, enquiry_id) references public.enquiries(tenant_id, id),
  foreign key (tenant_id, order_id) references public.sales_orders(tenant_id, id)
);
create table public.quotation_lines (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, quotation_id uuid not null, line_no int not null, item_id uuid not null,
  qty numeric(14,3) not null check (qty > 0), unit_price_paise bigint not null check (unit_price_paise >= 0),
  discount_bp int not null default 0 check (discount_bp between 0 and 10000), tax_rate_bp int not null default 0,
  unique (quotation_id, line_no),
  foreign key (tenant_id, quotation_id) references public.quotations(tenant_id, id) on delete cascade,
  foreign key (tenant_id, item_id) references public.items(tenant_id, id)
);
create trigger immutable before update or delete on public.quotation_lines for each row execute function app.immutable();

-- p_revises: an earlier quotation; the new one keeps its number with version + 1 and the old one becomes superseded.
create or replace function public.create_quotation(p_customer uuid, p_warehouse uuid, p_lines jsonb, p_valid_until date, p_notes text default '', p_enquiry uuid default null, p_revises uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); q uuid; l jsonb; it public.items; rate int; n int := 0; old_q public.quotations; num text; ver int := 1; enq uuid := p_enquiry;
begin
  perform app.require_role('owner','manager','sales');
  if jsonb_array_length(p_lines) = 0 then raise exception 'a quotation needs at least one line'; end if;
  if p_valid_until < current_date then raise exception 'the validity date is in the past'; end if;
  if p_revises is not null then
    select * into old_q from public.quotations where id = p_revises and tenant_id = t for update;
    if old_q.id is null then raise exception 'quotation not found'; end if;
    if old_q.status in ('accepted','superseded') then raise exception 'a quotation that is % cannot be revised', old_q.status; end if;
    num := old_q.number; ver := old_q.version + 1; enq := coalesce(enq, old_q.enquiry_id);
    update public.quotations set status = 'superseded', decided_at = now() where id = old_q.id;
  else num := app.next_number(t,'quo','QUO'); end if;
  insert into public.quotations (tenant_id, number, version, customer_id, warehouse_id, enquiry_id, valid_until, notes, created_by)
  values (t, num, ver, p_customer, p_warehouse, enq, p_valid_until, coalesce(p_notes,''), auth.uid()) returning quotations.id into q;
  for l in select * from jsonb_array_elements(p_lines) loop
    select * into it from public.items where tenant_id = t and id = (l->>'item_id')::uuid and active;
    if it.id is null then raise exception 'unknown or inactive item'; end if;
    select tc.rate_bp into rate from public.tax_codes tc where tc.tenant_id = t and tc.id = it.tax_code_id;
    n := n + 1;
    insert into public.quotation_lines (tenant_id, quotation_id, line_no, item_id, qty, unit_price_paise, discount_bp, tax_rate_bp)
    values (t, q, n, it.id, (l->>'qty')::numeric, coalesce((l->>'unit_price_paise')::bigint, it.sale_price_paise), coalesce((l->>'discount_bp')::int, 0), coalesce(rate,0));
    rate := null;
  end loop;
  if enq is not null then update public.enquiries set status = 'quoted' where id = enq and tenant_id = t and status = 'open'; end if;
  return q;
end $$;
create or replace function public.send_quotation(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','sales');
  update public.quotations set status = 'sent' where id = p_id and tenant_id = app.tenant_id() and status = 'draft';
  if not found then raise exception 'only a draft quotation can be marked as sent'; end if;
end $$;
create or replace function public.reject_quotation(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','sales');
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'record why the customer said no'; end if;
  update public.quotations set status = 'rejected', reject_reason = trim(p_reason), decided_at = now() where id = p_id and tenant_id = app.tenant_id() and status = 'sent';
  if not found then raise exception 'only a sent quotation can be rejected'; end if;
end $$;
-- Accepting creates a draft order at the quoted prices and tax rates.
create or replace function public.accept_quotation(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); q public.quotations; so uuid;
begin
  perform app.require_role('owner','manager','sales');
  select * into q from public.quotations where id = p_id and tenant_id = t for update;
  if q.id is null then raise exception 'quotation not found'; end if;
  if q.status <> 'sent' then raise exception 'only a sent quotation can be accepted (this one is %)', q.status; end if;
  if q.valid_until < current_date then raise exception 'this quotation expired on %; revise it first', q.valid_until; end if;
  so := public.create_sales_order(q.customer_id, q.warehouse_id,
    (select jsonb_agg(jsonb_build_object('item_id', item_id, 'qty', qty, 'unit_price_paise', unit_price_paise, 'discount_bp', discount_bp) order by line_no) from public.quotation_lines where quotation_id = q.id),
    'From quotation ' || q.number || ' v' || q.version);
  update public.sales_order_lines sl set tax_rate_bp = ql.tax_rate_bp from public.quotation_lines ql where sl.order_id = so and ql.quotation_id = q.id and ql.line_no = sl.line_no;
  update public.quotations set status = 'accepted', order_id = so, decided_at = now() where id = q.id;
  if q.enquiry_id is not null then update public.enquiries set status = 'won' where id = q.enquiry_id; end if;
  return so;
end $$;

-- ---------------------------------------------------------------- order amendments
create table public.order_amendments (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, order_id uuid not null,
  reason text not null, changes jsonb not null, old_total_paise bigint not null, new_total_paise bigint not null,
  created_by uuid, created_at timestamptz not null default now(),
  foreign key (tenant_id, order_id) references public.sales_orders(tenant_id, id)
);
create trigger immutable before update or delete on public.order_amendments for each row execute function app.immutable();
-- p_changes: [{line_id, qty}] to change (0 removes an untouched line) and [{item_id, qty}] to add.
create or replace function public.amend_sales_order(p_order uuid, p_changes jsonb, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); o public.sales_orders; ch jsonb; sl public.sales_order_lines; it public.items; q numeric; rate int; old_total bigint; new_total bigint;
        res numeric; over numeric; r record; c public.customers; log jsonb := '[]'; touched uuid[] := '{}'; i uuid; expo bigint;
begin
  perform app.require_role('owner','manager','sales');
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'a reason is required to amend an order'; end if;
  if jsonb_array_length(p_changes) = 0 then raise exception 'nothing was changed'; end if;
  select * into o from public.sales_orders where id = p_order and tenant_id = t for update;
  if o.id is null then raise exception 'order not found'; end if;
  if o.status not in ('draft','confirmed','partially_dispatched') then raise exception 'a % order cannot be amended; use a return or credit note', replace(o.status,'_',' '); end if;
  perform pg_advisory_xact_lock(hashtextextended(t::text, 7));
  old_total := app.order_total(o.id);
  for ch in select * from jsonb_array_elements(p_changes) loop
    q := (ch->>'qty')::numeric;
    if q is null or q < 0 then raise exception 'quantity must be zero or more'; end if;
    if ch->>'line_id' is not null then
      select * into sl from public.sales_order_lines where id = (ch->>'line_id')::uuid and order_id = o.id for update;
      if sl.id is null then raise exception 'line does not belong to this order'; end if;
      if q < sl.qty_dispatched then raise exception 'cannot go below the % already dispatched', sl.qty_dispatched using errcode = '23514'; end if;
      log := log || jsonb_build_object('item_id', sl.item_id, 'from', sl.qty, 'to', q);
      touched := touched || sl.item_id;
      if q = 0 then
        if (select count(*) from public.sales_order_lines where order_id = o.id) = 1 then raise exception 'an order needs at least one line; cancel it instead'; end if;
        delete from public.sales_order_lines where id = sl.id;
      else
        select coalesce(sum(qty),0) into res from public.reservations where so_line_id = sl.id;
        over := res - (q - sl.qty_dispatched);
        for r in select id, qty from public.reservations where so_line_id = sl.id order by created_at desc, id loop
          exit when over <= 0;
          if r.qty <= over then delete from public.reservations where id = r.id; over := over - r.qty;
          else update public.reservations set qty = qty - over where id = r.id; over := 0; end if;
        end loop;
        update public.sales_order_lines set qty = q where id = sl.id;
      end if;
      update public.purchase_requests set status = 'rejected', decision_reason = 'order amended' where so_line_id = sl.id and status = 'pending';
    else
      if q = 0 then raise exception 'a new line needs a quantity'; end if;
      select * into it from public.items where id = (ch->>'item_id')::uuid and tenant_id = t and active;
      if it.id is null then raise exception 'unknown or inactive item'; end if;
      select rate_bp into rate from public.tax_codes where id = it.tax_code_id and tenant_id = t;
      insert into public.sales_order_lines (tenant_id, order_id, line_no, item_id, qty, unit_price_paise, tax_rate_bp)
      values (t, o.id, (select max(line_no) + 1 from public.sales_order_lines where order_id = o.id), it.id, q, it.sale_price_paise, coalesce(rate,0));
      rate := null;
      log := log || jsonb_build_object('item_id', it.id, 'from', 0, 'to', q);
      touched := touched || it.id;
    end if;
  end loop;
  new_total := app.order_total(o.id);
  if o.status <> 'draft' and new_total > old_total then
    perform app.require_approved('sales_order', o.id, new_total);
    select * into c from public.customers where id = o.customer_id;
    if (select credit_check from public.tenants where id = t) and c.credit_limit_paise is not null then
      expo := app.customer_outstanding(t, c.id);  -- the amended order is already counted
      if expo > c.credit_limit_paise and not app.has_role('owner','manager') then
        raise exception 'credit limit exceeded (exposure % > limit %): a manager must make this change', expo, c.credit_limit_paise using errcode = '23514';
      end if;
    end if;
  end if;
  insert into public.order_amendments (tenant_id, order_id, reason, changes, old_total_paise, new_total_paise, created_by) values (t, o.id, trim(p_reason), log, old_total, new_total, auth.uid());
  if o.status <> 'draft' then
    foreach i in array touched loop perform app.fill_backorders(t, i, o.warehouse_id); end loop;
    update public.sales_orders set status = (select case when bool_and(qty_invoiced = qty) then 'invoiced' when bool_and(qty_dispatched = qty) then 'dispatched' when bool_or(qty_dispatched > 0) then 'partially_dispatched' else 'confirmed' end
      from public.sales_order_lines where order_id = o.id) where id = o.id;
  end if;
end $$;

-- ---------------------------------------------------------------- purchase requests without a sales order
create or replace function public.create_purchase_request(p_item uuid, p_warehouse uuid, p_qty numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); new_id uuid;
begin
  perform app.require_role('owner','manager','purchasing','warehouse','sales');
  if not exists (select 1 from public.items where id = p_item and tenant_id = t and active and kind = 'stock') then raise exception 'choose an active stock item'; end if;
  insert into public.purchase_requests (tenant_id, number, item_id, warehouse_id, qty) values (t, app.next_number(t,'pr','PR'), p_item, p_warehouse, p_qty) returning purchase_requests.id into new_id;
  return new_id;
end $$;
-- One request per item at or below its reorder level, topping up to twice the level; skips items already on request or on order.
create or replace function public.request_reorders() returns int
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); s record; n int := 0;
begin
  perform app.require_role('owner','manager','purchasing','warehouse');
  for s in select i.id as item_id, w.id as warehouse_id, i.reorder_level,
      coalesce((select sum(qty) from public.stock_movements m where m.item_id = i.id and m.warehouse_id = w.id), 0) - coalesce((select sum(qty) from public.reservations r where r.item_id = i.id and r.warehouse_id = w.id), 0) as avail
    from public.items i join public.warehouses w on w.tenant_id = i.tenant_id and w.active where i.tenant_id = t and i.active and i.kind = 'stock' and i.reorder_level > 0 loop
    continue when s.avail > s.reorder_level;
    -- a warehouse that has never held the item is not a reorder point for it
    continue when not exists (select 1 from public.stock_movements where item_id = s.item_id and warehouse_id = s.warehouse_id);
    continue when exists (select 1 from public.purchase_requests where tenant_id = t and item_id = s.item_id and warehouse_id = s.warehouse_id and status = 'pending');
    continue when exists (select 1 from public.purchase_orders p join public.purchase_order_lines l on l.po_id = p.id where p.tenant_id = t and p.warehouse_id = s.warehouse_id and l.item_id = s.item_id and p.status in ('open','partially_received'));
    perform public.create_purchase_request(s.item_id, s.warehouse_id, s.reorder_level * 2 - greatest(s.avail, 0)); n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- supplier quotes on a purchase request
create table public.supplier_quotes (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, request_id uuid not null, supplier_id uuid not null,
  unit_cost_paise bigint check (unit_cost_paise >= 0), lead_days int check (lead_days between 0 and 365), notes text not null default '',
  invited_at timestamptz not null default now(), quoted_at timestamptz, chosen boolean not null default false,
  unique (request_id, supplier_id), check ((unit_cost_paise is null) = (quoted_at is null)),
  foreign key (tenant_id, request_id) references public.purchase_requests(tenant_id, id),
  foreign key (tenant_id, supplier_id) references public.suppliers(tenant_id, id)
);
create or replace function public.invite_quotes(p_request uuid, p_suppliers uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); n int;
begin
  perform app.require_role('owner','manager','purchasing');
  if not exists (select 1 from public.purchase_requests where id = p_request and tenant_id = t and status = 'pending') then raise exception 'request is not pending'; end if;
  if coalesce(cardinality(p_suppliers),0) = 0 then raise exception 'choose at least one supplier'; end if;
  insert into public.supplier_quotes (tenant_id, request_id, supplier_id) select t, p_request, s from unnest(p_suppliers) s on conflict do nothing;
  get diagnostics n = row_count; return n;
end $$;
create or replace function public.record_quote(p_quote uuid, p_unit_cost_paise bigint, p_lead_days int, p_notes text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','purchasing');
  if p_unit_cost_paise is null then raise exception 'enter the quoted price'; end if;
  update public.supplier_quotes q set unit_cost_paise = p_unit_cost_paise, lead_days = p_lead_days, notes = coalesce(p_notes,''), quoted_at = now()
    from public.purchase_requests r where q.id = p_quote and q.tenant_id = app.tenant_id() and r.id = q.request_id and r.status = 'pending';
  if not found then raise exception 'this request is already decided'; end if;
end $$;

alter table public.purchase_orders add column supplier_ack_ref text, add column promised_on date, add column cancel_reason text;
-- Choosing a quote runs the normal approval gates and creates the purchase order. A dearer quote needs a reason.
create or replace function public.choose_quote(p_quote uuid, p_reason text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); q public.supplier_quotes; po uuid;
begin
  select * into q from public.supplier_quotes where id = p_quote and tenant_id = t for update;
  if q.id is null then raise exception 'quote not found'; end if;
  if q.quoted_at is null then raise exception 'this supplier has not quoted yet'; end if;
  if exists (select 1 from public.supplier_quotes where request_id = q.request_id and unit_cost_paise < q.unit_cost_paise) and length(trim(coalesce(p_reason,''))) < 5 then
    raise exception 'a cheaper quote exists: give a reason for choosing this one' using errcode = '23514';
  end if;
  po := public.approve_purchase_request(q.request_id, q.supplier_id, q.unit_cost_paise);
  update public.supplier_quotes set chosen = true, notes = case when p_reason is null then notes else notes || ' [chosen: ' || trim(p_reason) || ']' end where id = q.id;
  update public.purchase_orders set promised_on = current_date + q.lead_days where id = po and q.lead_days is not null;
  return po;
end $$;
create or replace function public.acknowledge_po(p_po uuid, p_ref text, p_promised date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','purchasing');
  update public.purchase_orders set supplier_ack_ref = nullif(trim(coalesce(p_ref,'')),''), promised_on = p_promised where id = p_po and tenant_id = app.tenant_id() and status in ('open','partially_received');
  if not found then raise exception 'this order is no longer open'; end if;
end $$;
create or replace function public.cancel_po(p_po uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','purchasing');
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'a cancellation reason is required'; end if;
  update public.purchase_orders set status = 'cancelled', cancel_reason = trim(p_reason) where id = p_po and tenant_id = app.tenant_id() and status = 'open';
  if not found then raise exception 'only an order with nothing received can be cancelled'; end if;
  -- let the shortage be requested again
  update public.purchase_requests set status = 'rejected', decision_reason = 'purchase order cancelled' where id = (select request_id from public.purchase_orders where id = p_po);
end $$;

-- ---------------------------------------------------------------- returns to suppliers
alter table public.stock_movements drop constraint stock_movements_kind_check;
alter table public.stock_movements add constraint stock_movements_kind_check check (kind in ('receipt','dispatch','adjustment','customer_return','supplier_return','transfer_out','transfer_in','reversal'));
alter table public.supplier_bills add column debited_paise bigint not null default 0 check (debited_paise >= 0);
alter table public.supplier_bills add constraint bill_settled_within_total check (paid_paise + debited_paise <= total_paise);
create table public.supplier_returns (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, number text not null,
  po_id uuid not null, po_line_id uuid not null, bill_id uuid, qty numeric(14,3) not null check (qty > 0), reason text not null,
  value_paise bigint not null, tax_paise bigint not null, refunded_paise bigint not null default 0,
  created_by uuid, created_at timestamptz not null default now(), unique (tenant_id, number),
  foreign key (tenant_id, po_id) references public.purchase_orders(tenant_id, id),
  foreign key (tenant_id, po_line_id) references public.purchase_order_lines(tenant_id, id),
  foreign key (tenant_id, bill_id) references public.supplier_bills(tenant_id, id)
);
create trigger immutable before update or delete on public.supplier_returns for each row execute function app.immutable();
create trigger audit after insert on public.supplier_returns for each row execute function app.audit();
-- Not billed yet: the receipt is reduced and the order re-opens for a replacement.
-- Already billed: a debit note reduces what is owed; anything already paid comes back as a supplier refund.
create or replace function public.return_to_supplier(p_po_line uuid, p_qty numeric, p_reason text, p_lots jsonb default null, p_bill uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); pl public.purchase_order_lines; po public.purchase_orders; it public.items; b public.supplier_bills; free numeric; ret uuid; val bigint; tax bigint := 0; stockval bigint; pk record; back bigint := 0; done numeric;
begin
  perform app.require_role('owner','manager','purchasing','accountant');
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'a reason is required'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'quantity must be positive'; end if;
  select * into pl from public.purchase_order_lines where id = p_po_line and tenant_id = t for update;
  if pl.id is null then raise exception 'purchase order line not found'; end if;
  select * into po from public.purchase_orders where id = pl.po_id for update;
  select * into it from public.items where id = pl.item_id;
  perform pg_advisory_xact_lock(hashtextextended(t::text, 7));
  select coalesce((select sum(qty) from public.stock_movements where item_id = it.id and warehouse_id = po.warehouse_id),0) - coalesce((select sum(qty) from public.reservations where item_id = it.id and warehouse_id = po.warehouse_id),0) into free;
  if p_qty > free then raise exception 'only % of % is free to return (the rest is reserved or gone)', free, it.sku using errcode = '23514'; end if;
  val := round(p_qty * pl.unit_cost_paise)::bigint; stockval := round(p_qty * it.cost_paise)::bigint;
  if p_bill is null then
    if p_qty > pl.qty_received - pl.qty_billed then raise exception 'only % is received and not billed; choose the bill to return billed goods', pl.qty_received - pl.qty_billed using errcode = '23514'; end if;
    update public.purchase_order_lines set qty_received = qty_received - p_qty where id = pl.id;
    update public.purchase_orders set status = case when exists (select 1 from public.purchase_order_lines where po_id = po.id and qty_received > 0) then 'partially_received' else 'open' end where id = po.id;
  else
    select * into b from public.supplier_bills where id = p_bill and po_id = po.id and tenant_id = t for update;
    if b.id is null then raise exception 'that bill is not for this order'; end if;
    select coalesce(sum(qty),0) into done from public.supplier_returns where po_line_id = pl.id and bill_id is not null;
    if p_qty > pl.qty_billed - done then raise exception 'only % of this line is billed and not yet returned', pl.qty_billed - done using errcode = '23514'; end if;
    tax := app.line_tax(val, pl.tax_rate_bp);
    if val + tax > b.total_paise - b.debited_paise then raise exception 'the return is worth more than this bill' using errcode = '23514'; end if;
    back := greatest(val + tax - (b.total_paise - b.paid_paise - b.debited_paise), 0);
    update public.supplier_bills set paid_paise = paid_paise - back, debited_paise = debited_paise + val + tax where id = b.id;
  end if;
  insert into public.supplier_returns (tenant_id, number, po_id, po_line_id, bill_id, qty, reason, value_paise, tax_paise, refunded_paise, created_by)
  values (t, app.next_number(t,'sret','SR'), po.id, pl.id, p_bill, p_qty, trim(p_reason), val, tax, back, auth.uid()) returning supplier_returns.id into ret;
  if it.tracking = 'none' then
    insert into public.stock_movements (tenant_id, item_id, warehouse_id, qty, kind, unit_cost_paise, ref_type, ref_id, reason, created_by) values (t, it.id, po.warehouse_id, -p_qty, 'supplier_return', it.cost_paise, 'supplier_return', ret, trim(p_reason), auth.uid());
  else
    for pk in select * from app.pick_lots(t, it.id, po.warehouse_id, p_qty, p_lots, true) loop
      insert into public.stock_movements (tenant_id, item_id, warehouse_id, qty, kind, unit_cost_paise, ref_type, ref_id, reason, lot_id, created_by) values (t, it.id, po.warehouse_id, -pk.qty, 'supplier_return', it.cost_paise, 'supplier_return', ret, trim(p_reason), pk.lot_id, auth.uid());
    end loop;
  end if;
  perform app.post_journal(t, current_date, 'Return to supplier', 'supplier_return', ret, jsonb_build_array(
    jsonb_build_object('key', case when p_bill is null then 'grni' else 'ap' end, 'debit', val + tax - back), jsonb_build_object('key','bank','debit',back),
    jsonb_build_object('key','gst_input','credit',tax), jsonb_build_object('key','inventory','credit',stockval),
    jsonb_build_object('key','stock_loss','debit',greatest(stockval - val,0)), jsonb_build_object('key','stock_gain','credit',greatest(val - stockval,0))));
  return ret;
end $$;
create or replace function public.pay_supplier_bill(p_bill uuid, p_amount_paise bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); b public.supplier_bills;
begin
  perform app.require_role('owner','accountant');
  select * into b from public.supplier_bills where id = p_bill and tenant_id = t for update;
  if b.id is null then raise exception 'bill not found'; end if;
  if p_amount_paise <= 0 or b.paid_paise + b.debited_paise + p_amount_paise > b.total_paise then raise exception 'payment exceeds the bill balance' using errcode = '23514'; end if;
  update public.supplier_bills set paid_paise = paid_paise + p_amount_paise where id = b.id;
  perform app.post_journal(t, current_date, 'Supplier payment', 'supplier_payment', b.id, jsonb_build_array(
    jsonb_build_object('key','ap','debit',p_amount_paise), jsonb_build_object('key','bank','credit',p_amount_paise)));
end $$;

create or replace view public.supplier_performance with (security_invoker = true) as
select s.tenant_id, s.id as supplier_id, s.name as supplier_name, count(distinct p.id) as orders,
  count(distinct p.id) filter (where p.promised_on is not null and f.first_receipt is not null) as measured,
  count(distinct p.id) filter (where f.first_receipt <= p.promised_on) as on_time,
  round(avg(f.first_receipt - p.created_at::date), 1) as avg_days_to_receive,
  coalesce(sum(l.received), 0) as qty_received, coalesce(sum(l.returned), 0) as qty_returned
from public.suppliers s left join public.purchase_orders p on p.supplier_id = s.id and p.status <> 'cancelled'
left join lateral (select min(g.created_at)::date as first_receipt from public.goods_receipts g where g.po_id = p.id) f on true
left join lateral (select sum(pl.qty_received) as received, (select sum(r.qty) from public.supplier_returns r where r.po_id = p.id) as returned from public.purchase_order_lines pl where pl.po_id = p.id) l on true
group by s.tenant_id, s.id, s.name;

-- ---------------------------------------------------------------- bins (where in the warehouse; never affects value)
create table public.bins (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, warehouse_id uuid not null,
  code text not null check (code ~ '^[A-Za-z0-9._-]{1,20}$'), active boolean not null default true,
  unique (warehouse_id, code), unique (tenant_id, id), foreign key (tenant_id, warehouse_id) references public.warehouses(tenant_id, id)
);
create table public.bin_moves (
  id uuid primary key default gen_random_uuid(), seq bigint generated always as identity, tenant_id uuid not null, bin_id uuid not null, item_id uuid not null,
  qty numeric(14,3) not null check (qty <> 0), why text not null, created_by uuid, created_at timestamptz not null default now(),
  foreign key (tenant_id, bin_id) references public.bins(tenant_id, id), foreign key (tenant_id, item_id) references public.items(tenant_id, id)
);
create index on public.bin_moves (item_id, bin_id);
create trigger immutable before update or delete on public.bin_moves for each row execute function app.immutable();
create or replace view public.bin_stock with (security_invoker = true) as
select b.tenant_id, b.warehouse_id, b.id as bin_id, b.code as bin_code, m.item_id, i.sku, i.name as item_name, w.name as warehouse_name, sum(m.qty) as qty
from public.bin_moves m join public.bins b on b.id = m.bin_id join public.items i on i.id = m.item_id join public.warehouses w on w.id = b.warehouse_id
group by b.tenant_id, b.warehouse_id, b.id, b.code, m.item_id, i.sku, i.name, w.name having sum(m.qty) <> 0;
create or replace function app.unbinned(p_item uuid, p_wh uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(qty) from public.stock_movements where item_id = p_item and warehouse_id = p_wh), 0)
       - coalesce((select sum(m.qty) from public.bin_moves m join public.bins b on b.id = m.bin_id where m.item_id = p_item and b.warehouse_id = p_wh), 0)
$$;
create or replace function public.create_bin(p_warehouse uuid, p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform app.require_role('owner','manager','warehouse');
  insert into public.bins (tenant_id, warehouse_id, code) values (app.tenant_id(), p_warehouse, upper(trim(p_code))) returning bins.id into new_id; return new_id;
end $$;
-- Moves stock from the receiving area (no bin) into a bin, or from one bin to another.
create or replace function public.putaway(p_item uuid, p_to_bin uuid, p_qty numeric, p_from_bin uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); b public.bins; f public.bins; have numeric;
begin
  perform app.require_role('owner','manager','warehouse');
  if p_qty is null or p_qty <= 0 then raise exception 'quantity must be positive'; end if;
  perform pg_advisory_xact_lock(hashtextextended(t::text, 7));
  select * into b from public.bins where id = p_to_bin and tenant_id = t and active;
  if b.id is null then raise exception 'choose an active bin'; end if;
  if p_from_bin is null then
    have := app.unbinned(p_item, b.warehouse_id);
    if p_qty > have then raise exception 'only % is waiting to be put away', have using errcode = '23514'; end if;
  else
    select * into f from public.bins where id = p_from_bin and tenant_id = t;
    if f.id is null or f.warehouse_id <> b.warehouse_id or f.id = b.id then raise exception 'choose two different bins in the same warehouse'; end if;
    select coalesce(sum(qty),0) into have from public.bin_moves where bin_id = f.id and item_id = p_item;
    if p_qty > have then raise exception 'bin % holds only %', f.code, have using errcode = '23514'; end if;
    insert into public.bin_moves (tenant_id, bin_id, item_id, qty, why, created_by) values (t, f.id, p_item, -p_qty, 'moved', auth.uid());
  end if;
  insert into public.bin_moves (tenant_id, bin_id, item_id, qty, why, created_by) values (t, b.id, p_item, p_qty, case when p_from_bin is null then 'putaway' else 'moved' end, auth.uid());
end $$;
-- Bins may never claim more than the warehouse holds: stock that leaves without a pick is taken from the fullest bins.
create or replace function app.trim_bins() returns trigger language plpgsql security definer set search_path = '' as $$
declare over numeric; b record; take numeric;
begin
  over := -app.unbinned(new.item_id, new.warehouse_id);
  if over <= 0 then return null; end if;
  for b in select m.bin_id, sum(m.qty) as q from public.bin_moves m join public.bins bn on bn.id = m.bin_id where m.item_id = new.item_id and bn.warehouse_id = new.warehouse_id group by m.bin_id having sum(m.qty) > 0 order by 2 desc, 1 loop
    exit when over <= 0; take := least(over, b.q);
    insert into public.bin_moves (tenant_id, bin_id, item_id, qty, why, created_by) values (new.tenant_id, b.bin_id, new.item_id, -take, new.kind, auth.uid()); over := over - take;
  end loop;
  return null;
end $$;
create trigger trim_bins after insert on public.stock_movements for each row when (new.qty < 0) execute function app.trim_bins();

-- ---------------------------------------------------------------- pick & pack
create table public.pick_lists (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, number text not null, order_id uuid not null,
  status text not null default 'open' check (status in ('open','picked','packed','shipped','cancelled')), packages int check (packages > 0), weight_kg numeric(10,3) check (weight_kg > 0), dispatch_id uuid,
  created_by uuid, created_at timestamptz not null default now(), unique (tenant_id, number), unique (tenant_id, id),
  foreign key (tenant_id, order_id) references public.sales_orders(tenant_id, id)
);
create unique index pick_one_active on public.pick_lists (order_id) where status in ('open','picked','packed');
create table public.pick_lines (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, pick_id uuid not null, so_line_id uuid not null, item_id uuid not null, bin_id uuid,
  qty numeric(14,3) not null check (qty > 0), picked numeric(14,3) check (picked >= 0 and picked <= qty),
  foreign key (tenant_id, pick_id) references public.pick_lists(tenant_id, id)
);
create or replace function public.create_pick(p_order uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); o public.sales_orders; pk uuid; l record; b record; need numeric; take numeric; n int := 0;
begin
  perform app.require_role('owner','manager','warehouse');
  select * into o from public.sales_orders where id = p_order and tenant_id = t for update;
  if o.id is null or o.status not in ('confirmed','partially_dispatched') then raise exception 'only a confirmed order can be picked'; end if;
  if exists (select 1 from public.pick_lists where order_id = o.id and status in ('open','picked','packed')) then raise exception 'this order already has a pick list in progress'; end if;
  insert into public.pick_lists (tenant_id, number, order_id, created_by) values (t, app.next_number(t,'pick','PICK'), o.id, auth.uid()) returning pick_lists.id into pk;
  for l in select sl.id, sl.item_id, sum(r.qty) as q from public.sales_order_lines sl join public.reservations r on r.so_line_id = sl.id where sl.order_id = o.id group by sl.id, sl.item_id, sl.line_no order by sl.line_no loop
    need := l.q;
    for b in select bs.bin_id, bs.qty - coalesce((select sum(x.qty) from public.pick_lines x where x.pick_id = pk and x.bin_id = bs.bin_id and x.item_id = l.item_id), 0) as qty
             from public.bin_stock bs where bs.item_id = l.item_id and bs.warehouse_id = o.warehouse_id order by bs.bin_code loop
      exit when need <= 0; take := least(need, b.qty); continue when take <= 0;
      insert into public.pick_lines (tenant_id, pick_id, so_line_id, item_id, bin_id, qty) values (t, pk, l.id, l.item_id, b.bin_id, take); need := need - take; n := n + 1;
    end loop;
    if need > 0 then insert into public.pick_lines (tenant_id, pick_id, so_line_id, item_id, qty) values (t, pk, l.id, l.item_id, need); n := n + 1; end if;
  end loop;
  if n = 0 then raise exception 'nothing is reserved for this order yet'; end if;
  return pk;
end $$;
-- p_lines: [{id, picked}]; missing lines count as fully picked.
create or replace function public.confirm_pick(p_pick uuid, p_lines jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); l public.pick_lines; got numeric; have numeric; total numeric := 0;
begin
  perform app.require_role('owner','manager','warehouse');
  update public.pick_lists set status = 'picked' where id = p_pick and tenant_id = t and status = 'open';
  if not found then raise exception 'pick list is not open'; end if;
  perform pg_advisory_xact_lock(hashtextextended(t::text, 7));
  for l in select * from public.pick_lines where pick_id = p_pick loop
    got := coalesce((select (x->>'picked')::numeric from jsonb_array_elements(p_lines) x where (x->>'id')::uuid = l.id), l.qty);
    if got < 0 or got > l.qty then raise exception 'picked quantity must be between 0 and %', l.qty using errcode = '23514'; end if;
    if got > 0 and l.bin_id is not null then
      select coalesce(sum(qty),0) into have from public.bin_moves where bin_id = l.bin_id and item_id = l.item_id;
      if have < got then raise exception 'a bin on this list no longer holds enough; cancel and create a new pick list' using errcode = '23514'; end if;
      insert into public.bin_moves (tenant_id, bin_id, item_id, qty, why, created_by) values (t, l.bin_id, l.item_id, -got, 'picked', auth.uid());
    end if;
    update public.pick_lines set picked = got where id = l.id; total := total + got;
  end loop;
  if total = 0 then raise exception 'nothing was picked; cancel the list instead'; end if;
end $$;
create or replace function public.pack_pick(p_pick uuid, p_packages int, p_weight numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','warehouse');
  if p_packages is null or p_packages < 1 then raise exception 'enter the number of packages'; end if;
  update public.pick_lists set status = 'packed', packages = p_packages, weight_kg = p_weight where id = p_pick and tenant_id = app.tenant_id() and status = 'picked';
  if not found then raise exception 'pick the goods before packing'; end if;
end $$;
create or replace function public.ship_pick(p_pick uuid, p_carrier_ref text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); pk public.pick_lists; d uuid;
begin
  perform app.require_role('owner','manager','warehouse');
  select * into pk from public.pick_lists where id = p_pick and tenant_id = t for update;
  if pk.id is null or pk.status <> 'packed' then raise exception 'pack the goods before shipping'; end if;
  d := public.dispatch_order(pk.order_id, (select jsonb_agg(jsonb_build_object('so_line_id', so_line_id, 'qty', q)) from (select so_line_id, sum(picked) q from public.pick_lines where pick_id = pk.id group by so_line_id having sum(picked) > 0) x), p_carrier_ref);
  update public.pick_lists set status = 'shipped', dispatch_id = d where id = pk.id;
  return d;
end $$;
create or replace function public.cancel_pick(p_pick uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','warehouse');
  -- goods already picked stay in the staging area (no bin) and can be put away again
  update public.pick_lists set status = 'cancelled' where id = p_pick and tenant_id = app.tenant_id() and status in ('open','picked','packed');
  if not found then raise exception 'pick list is already finished'; end if;
end $$;

-- ---------------------------------------------------------------- stock counts
create table public.stock_counts (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, number text not null, warehouse_id uuid not null,
  status text not null default 'open' check (status in ('open','posted','cancelled')), created_by uuid, created_at timestamptz not null default now(), posted_by uuid, posted_at timestamptz,
  unique (tenant_id, number), unique (tenant_id, id), foreign key (tenant_id, warehouse_id) references public.warehouses(tenant_id, id)
);
create unique index count_one_open on public.stock_counts (warehouse_id) where status = 'open';
create table public.stock_count_lines (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, count_id uuid not null, item_id uuid not null, lot_id uuid,
  system_qty numeric(14,3) not null, counted_qty numeric(14,3) check (counted_qty >= 0),
  foreign key (tenant_id, count_id) references public.stock_counts(tenant_id, id), foreign key (tenant_id, item_id) references public.items(tenant_id, id), foreign key (tenant_id, lot_id) references public.stock_lots(tenant_id, id)
);
create or replace function public.start_count(p_warehouse uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); c uuid;
begin
  perform app.require_role('owner','manager','warehouse');
  if exists (select 1 from public.stock_counts where warehouse_id = p_warehouse and status = 'open') then raise exception 'a count is already open for this warehouse'; end if;
  insert into public.stock_counts (tenant_id, number, warehouse_id, created_by) values (t, app.next_number(t,'cnt','CNT'), p_warehouse, auth.uid()) returning stock_counts.id into c;
  insert into public.stock_count_lines (tenant_id, count_id, item_id, lot_id, system_qty)
  select t, c, i.id, m.lot_id, coalesce(sum(m.qty), 0) from public.items i left join public.stock_movements m on m.item_id = i.id and m.warehouse_id = p_warehouse
  where i.tenant_id = t and i.kind = 'stock' and i.active group by i.id, i.tracking, m.lot_id having i.tracking = 'none' or coalesce(sum(m.qty), 0) <> 0;
  return c;
end $$;
create or replace function public.save_count(p_count uuid, p_lines jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','warehouse');
  if not exists (select 1 from public.stock_counts where id = p_count and tenant_id = app.tenant_id() and status = 'open') then raise exception 'count is not open'; end if;
  update public.stock_count_lines l set counted_qty = (x->>'counted')::numeric from jsonb_array_elements(p_lines) x where l.id = (x->>'id')::uuid and l.count_id = p_count;
end $$;
-- Posts the difference found by the counter, so movements made during the count are not lost. Uncounted lines are left alone.
create or replace function public.post_count(p_count uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); c public.stock_counts; l record; n int := 0;
begin
  perform app.require_role('owner','manager');
  select * into c from public.stock_counts where id = p_count and tenant_id = t for update;
  if c.id is null or c.status <> 'open' then raise exception 'count is not open'; end if;
  if not exists (select 1 from public.stock_count_lines where count_id = c.id and counted_qty is not null) then raise exception 'nothing has been counted yet'; end if;
  for l in select cl.*, s.lot_code from public.stock_count_lines cl left join public.stock_lots s on s.id = cl.lot_id where cl.count_id = c.id and cl.counted_qty is not null and cl.counted_qty <> cl.system_qty loop
    perform public.adjust_stock(l.item_id, c.warehouse_id, l.counted_qty - l.system_qty, 'Stock count ' || c.number, l.lot_code); n := n + 1;
  end loop;
  update public.stock_counts set status = 'posted', posted_by = auth.uid(), posted_at = now() where id = c.id;
  return n;
end $$;
create or replace function public.cancel_count(p_count uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','warehouse');
  update public.stock_counts set status = 'cancelled' where id = p_count and tenant_id = app.tenant_id() and status = 'open';
  if not found then raise exception 'count is not open'; end if;
end $$;

-- ---------------------------------------------------------------- alternate units (1 box = 12 nos)
create table public.item_units (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, item_id uuid not null, unit text not null check (length(trim(unit)) between 1 and 20),
  factor numeric(14,3) not null check (factor > 0), unique (item_id, unit), foreign key (tenant_id, item_id) references public.items(tenant_id, id)
);
create or replace function public.set_item_unit(p_item uuid, p_unit text, p_factor numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare u text := lower(trim(p_unit));
begin
  perform app.require_role('owner','manager','sales','purchasing');
  if u = (select lower(unit) from public.items where id = p_item and tenant_id = app.tenant_id()) then raise exception 'that is already the base unit'; end if;
  insert into public.item_units (tenant_id, item_id, unit, factor) values (app.tenant_id(), p_item, u, p_factor) on conflict (item_id, unit) do update set factor = excluded.factor;
end $$;
create or replace function public.remove_item_unit(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','sales','purchasing');
  delete from public.item_units where id = p_id and tenant_id = app.tenant_id();
end $$;

-- ---------------------------------------------------------------- RLS, tenant pinning and audit for the new tables
do $$ declare t text; begin
  foreach t in array array['enquiries','quotations','quotation_lines','order_amendments','supplier_quotes','supplier_returns','bins','bin_moves','pick_lists','pick_lines','stock_counts','stock_count_lines','item_units'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy tenant_read on public.%I for select to authenticated using (tenant_id = (select app.tenant_id()))', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['enquiries','quotations','supplier_quotes','bins','pick_lists','stock_counts'] loop
    execute format('create trigger audit after insert or update on public.%I for each row execute function app.audit()', t);
    execute format('create trigger forbid_tenant_change before update on public.%I for each row execute function app.forbid_tenant_change()', t);
  end loop;
end $$;
grant select on public.supplier_performance, public.bin_stock to authenticated;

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
