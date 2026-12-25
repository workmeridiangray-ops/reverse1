-- Financial statements, opening balances, expenses; tasks, departments, attendance, rosters, checklists;
-- notifications, attachments, saved views; coupons, support access, announcements, incidents, closure, leads, policy pages.

-- ---------------------------------------------------------------- statements
create or replace function public.account_balances(p_from date, p_to date) returns table (account_id uuid, code text, name text, type public.account_type, balance_paise bigint)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.code, a.name, a.type, coalesce(sum(l.debit_paise - l.credit_paise) filter (where e.id is not null), 0)::bigint
  from public.accounts a left join public.journal_lines l on l.account_id = a.id
  left join public.journal_entries e on e.id = l.entry_id and e.entry_date <= p_to and (p_from is null or e.entry_date >= p_from)
  group by a.id, a.code, a.name, a.type order by a.code
$$;
create or replace function public.account_ledger(p_account uuid, p_from date, p_to date)
returns table (entry_id uuid, number text, entry_date date, memo text, source_type text, source_id uuid, debit_paise bigint, credit_paise bigint, running_paise bigint)
language sql stable security invoker set search_path = '' as $$
  with opening as (select coalesce(sum(l.debit_paise - l.credit_paise), 0) as o from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where l.account_id = p_account and e.entry_date < p_from)
  select e.id, e.number, e.entry_date, e.memo, e.source_type, e.source_id, l.debit_paise, l.credit_paise,
    ((select o from opening) + sum(l.debit_paise - l.credit_paise) over (order by e.entry_date, e.number, l.id))::bigint
  from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
  where l.account_id = p_account and e.entry_date between p_from and p_to order by e.entry_date, e.number, l.id
$$;

-- ---------------------------------------------------------------- opening balances (all against owner equity)
alter table public.invoices alter column order_id drop not null;
alter table public.supplier_bills alter column po_id drop not null;
alter table public.supplier_bills add column supplier_id uuid, add column bill_date date not null default current_date, add column is_opening boolean not null default false;
alter table public.supplier_bills add foreign key (tenant_id, supplier_id) references public.suppliers(tenant_id, id);
alter table public.supplier_bills add constraint bill_has_supplier check (po_id is not null or supplier_id is not null);
alter table public.invoices add column is_opening boolean not null default false;

create or replace view public.payables_ageing with (security_invoker = true) as
select b.tenant_id, b.id as bill_id, b.number, b.supplier_ref, s.name as supplier_name, b.bill_date, b.bill_date + b.due_days as due_date,
  (b.total_paise - b.paid_paise - b.debited_paise) as balance_paise, greatest(current_date - (b.bill_date + b.due_days), 0) as days_overdue,
  case when current_date <= b.bill_date + b.due_days then 'current' when current_date - (b.bill_date + b.due_days) <= 30 then '1-30'
       when current_date - (b.bill_date + b.due_days) <= 60 then '31-60' when current_date - (b.bill_date + b.due_days) <= 90 then '61-90' else '90+' end as bucket
from public.supplier_bills b left join public.purchase_orders po on po.id = b.po_id join public.suppliers s on s.id = coalesce(b.supplier_id, po.supplier_id)
where b.total_paise - b.paid_paise - b.debited_paise > 0;

-- p_rows by kind: customer/supplier [{party, ref, date, amount_paise}], stock [{sku, warehouse, qty, cost_paise, lot?, expiry?}], account [{code, debit, credit}]
create or replace function public.import_opening(p_kind text, p_date date, p_rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); r jsonb; n int := 0; pid uuid; doc uuid; amt bigint; it public.items; wh uuid; mv uuid; lot uuid; v bigint; e uuid; d bigint := 0; c bigint := 0; eq uuid := app.account_id(app.tenant_id(), 'equity'); acc public.accounts; q numeric;
begin
  perform app.require_role('owner','accountant');
  if p_date > current_date then raise exception 'the opening date cannot be in the future'; end if;
  if jsonb_array_length(p_rows) = 0 then raise exception 'no rows to import'; end if;
  if p_kind = 'account' then
    if exists (select 1 from public.journal_entries where tenant_id = t and source_type = 'opening_accounts') then raise exception 'opening account balances were already entered; use a manual journal to correct them'; end if;
    insert into public.journal_entries (tenant_id, number, entry_date, memo, source_type, created_by) values (t, app.next_number(t,'journal','JV'), p_date, 'Opening balances', 'opening_accounts', auth.uid()) returning id into e;
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1;
    if p_kind in ('customer','supplier') then
      amt := (r->>'amount_paise')::bigint;
      if amt is null or amt <= 0 then raise exception 'row %: amount must be above zero', n; end if;
      if (r->>'date')::date > p_date then raise exception 'row %: the document date is after the opening date', n; end if;
      if p_kind = 'customer' then
        select id into pid from public.customers where tenant_id = t and lower(name) = lower(trim(r->>'party'));
        if pid is null then raise exception 'row %: customer "%" not found', n, r->>'party'; end if;
        insert into public.invoices (tenant_id, number, customer_id, invoice_date, subtotal_paise, tax_paise, total_paise, is_opening, created_by)
        values (t, 'OB-' || trim(r->>'ref'), pid, (r->>'date')::date, amt, 0, amt, true, auth.uid()) returning id into doc;
        perform app.post_journal(t, p_date, 'Opening receivable ' || (r->>'ref'), 'opening', doc, jsonb_build_array(jsonb_build_object('key','ar','debit',amt), jsonb_build_object('key','equity','credit',amt)));
      else
        select id into pid from public.suppliers where tenant_id = t and lower(name) = lower(trim(r->>'party'));
        if pid is null then raise exception 'row %: supplier "%" not found', n, r->>'party'; end if;
        insert into public.supplier_bills (tenant_id, number, supplier_id, supplier_ref, bill_date, subtotal_paise, tax_paise, total_paise, is_opening, created_by)
        values (t, 'OB-' || app.next_number(t,'bill','BILL'), pid, trim(r->>'ref'), (r->>'date')::date, amt, 0, amt, true, auth.uid()) returning id into doc;
        perform app.post_journal(t, p_date, 'Opening payable ' || (r->>'ref'), 'opening', doc, jsonb_build_array(jsonb_build_object('key','equity','debit',amt), jsonb_build_object('key','ap','credit',amt)));
      end if;
    elsif p_kind = 'stock' then
      select * into it from public.items where tenant_id = t and lower(sku) = lower(trim(r->>'sku')) and kind = 'stock';
      if it.id is null then raise exception 'row %: stock item "%" not found', n, r->>'sku'; end if;
      select id into wh from public.warehouses where tenant_id = t and lower(code) = lower(trim(r->>'warehouse'));
      if wh is null then raise exception 'row %: warehouse "%" not found', n, r->>'warehouse'; end if;
      q := (r->>'qty')::numeric;
      if q is null or q <= 0 then raise exception 'row %: quantity must be above zero', n; end if;
      if exists (select 1 from public.stock_movements where item_id = it.id and warehouse_id = wh and ref_type <> 'opening') then raise exception 'row %: % already has stock activity here; use a stock adjustment', n, it.sku; end if;
      lot := case when it.tracking = 'none' then null else app.lot_for(t, it.id, r->>'lot', nullif(r->>'expiry','')::date, true) end;
      v := coalesce((r->>'cost_paise')::bigint, it.cost_paise);
      if app.stock_held(t, it.id) = 0 then update public.items set cost_paise = v where id = it.id;
      elsif v <> it.cost_paise then raise exception 'row %: % was already loaded at a different cost', n, it.sku; end if;
      mv := gen_random_uuid();
      insert into public.stock_movements (id, tenant_id, item_id, warehouse_id, qty, kind, unit_cost_paise, ref_type, ref_id, reason, lot_id, created_by) values (mv, t, it.id, wh, q, 'adjustment', v, 'opening', mv, 'Opening stock', lot, auth.uid());
      v := round(q * v)::bigint;
      if v > 0 then perform app.post_journal(t, p_date, 'Opening stock ' || it.sku, 'opening', mv, jsonb_build_array(jsonb_build_object('key','inventory','debit',v), jsonb_build_object('key','equity','credit',v))); end if;
      perform app.fill_backorders(t, it.id, wh);
    elsif p_kind = 'account' then
      select * into acc from public.accounts where tenant_id = t and code = trim(r->>'code') and active;
      if acc.id is null then raise exception 'row %: account "%" not found', n, r->>'code'; end if;
      if acc.system_key in ('ar','ap','inventory','grni') then raise exception 'row %: % comes from the customer, supplier and stock imports, not from here', n, acc.name; end if;
      if acc.id = eq then raise exception 'row %: owner equity is worked out automatically', n; end if;
      insert into public.journal_lines (tenant_id, entry_id, account_id, debit_paise, credit_paise) values (t, e, acc.id, coalesce((r->>'debit')::bigint,0), coalesce((r->>'credit')::bigint,0));
      d := d + coalesce((r->>'debit')::bigint,0); c := c + coalesce((r->>'credit')::bigint,0);
    else raise exception 'unknown opening kind'; end if;
  end loop;
  if p_kind = 'account' and d <> c then
    insert into public.journal_lines (tenant_id, entry_id, account_id, debit_paise, credit_paise) values (t, e, eq, greatest(c - d, 0), greatest(d - c, 0));
  end if;
  return n;
end $$;

-- ---------------------------------------------------------------- everyday expenses (rent, fuel …) paid straight from the bank
create table public.expenses (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, number text not null,
  account_id uuid not null, spent_on date not null, description text not null check (length(trim(description)) >= 3),
  net_paise bigint not null check (net_paise > 0), tax_paise bigint not null default 0 check (tax_paise >= 0), reference text, created_by uuid, created_at timestamptz not null default now(),
  unique (tenant_id, number), foreign key (tenant_id, account_id) references public.accounts(tenant_id, id)
);
create trigger immutable before update or delete on public.expenses for each row execute function app.immutable();
create or replace function public.record_expense(p_account uuid, p_date date, p_desc text, p_net bigint, p_tax bigint, p_reference text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); x uuid; e uuid; acc public.accounts;
begin
  perform app.require_role('owner','accountant');
  select * into acc from public.accounts where id = p_account and tenant_id = t and active;
  if acc.id is null or acc.type <> 'expense' then raise exception 'choose an expense account'; end if;
  insert into public.expenses (tenant_id, number, account_id, spent_on, description, net_paise, tax_paise, reference, created_by)
  values (t, app.next_number(t,'exp','EXP'), acc.id, p_date, trim(p_desc), p_net, coalesce(p_tax,0), p_reference, auth.uid()) returning expenses.id into x;
  insert into public.journal_entries (tenant_id, number, entry_date, memo, source_type, source_id, created_by) values (t, app.next_number(t,'journal','JV'), p_date, 'Expense: ' || trim(p_desc), 'expense', x, auth.uid()) returning id into e;
  insert into public.journal_lines (tenant_id, entry_id, account_id, debit_paise) values (t, e, acc.id, p_net);
  if coalesce(p_tax,0) > 0 then insert into public.journal_lines (tenant_id, entry_id, account_id, debit_paise) values (t, e, app.account_id(t,'gst_input'), p_tax); end if;
  insert into public.journal_lines (tenant_id, entry_id, account_id, credit_paise) values (t, e, app.account_id(t,'bank'), p_net + coalesce(p_tax,0));
  return x;
end $$;

-- more management reports
create or replace view public.purchases_by_supplier with (security_invoker = true) as
select p.tenant_id, s.name as supplier_name, count(distinct p.id) as orders, coalesce(sum(round(l.qty * l.unit_cost_paise)),0)::bigint as ordered_paise, coalesce(sum(round(l.qty_received * l.unit_cost_paise)),0)::bigint as received_paise
from public.purchase_orders p join public.suppliers s on s.id = p.supplier_id join public.purchase_order_lines l on l.po_id = p.id where p.status <> 'cancelled' group by p.tenant_id, s.id, s.name;
create or replace view public.branch_sales with (security_invoker = true) as
select i.tenant_id, b.code as branch, w.name as warehouse_name, count(distinct i.id) as invoices, sum(i.subtotal_paise)::bigint as net_paise, sum(i.total_paise - i.paid_paise - i.credited_paise)::bigint as unpaid_paise
from public.invoices i join public.sales_orders o on o.id = i.order_id join public.warehouses w on w.id = o.warehouse_id join public.branches b on b.id = w.branch_id group by i.tenant_id, b.code, w.id, w.name;
create or replace view public.shortages with (security_invoker = true) as
select o.tenant_id, o.id as order_id, o.number, o.order_date, c.name as customer_name, i.sku, l.qty - l.qty_dispatched as open_qty,
  l.qty - l.qty_dispatched - coalesce((select sum(r.qty) from public.reservations r where r.so_line_id = l.id), 0) as short_qty
from public.sales_orders o join public.sales_order_lines l on l.order_id = o.id join public.items i on i.id = l.item_id and i.kind = 'stock' join public.customers c on c.id = o.customer_id
where o.status in ('confirmed','partially_dispatched') and l.qty - l.qty_dispatched > coalesce((select sum(r.qty) from public.reservations r where r.so_line_id = l.id), 0);
grant select on public.purchases_by_supplier, public.branch_sales, public.shortages to authenticated;

-- ---------------------------------------------------------------- notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, user_id uuid not null,
  kind text not null, title text not null, link text not null, read_at timestamptz, created_at timestamptz not null default now(),
  email_state text not null default 'none' check (email_state in ('none','pending','sent','failed')), email_attempts int not null default 0
);
create index on public.notifications (user_id, tenant_id, created_at desc);
create index on public.notifications (created_at) where email_state = 'pending';
create table public.notification_prefs (user_id uuid not null, tenant_id uuid not null references public.tenants(id) on delete cascade, kind text not null, in_app boolean not null default true, email boolean not null default false, primary key (user_id, tenant_id, kind));
alter table public.notifications enable row level security; alter table public.notification_prefs enable row level security;
create policy own on public.notifications for select to authenticated using (user_id = (select auth.uid()) and tenant_id = (select app.tenant_id()));
create policy own on public.notification_prefs for select to authenticated using (user_id = (select auth.uid()) and tenant_id = (select app.tenant_id()));
grant select on public.notifications, public.notification_prefs to authenticated;
create or replace function app.notification_kinds() returns text[] language sql immutable as $$ select array['approval','decision','task','leave','stock'] $$;
create or replace function app.notify(p_tenant uuid, p_user uuid, p_kind text, p_title text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
declare a boolean := true; m boolean := false;
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  if not exists (select 1 from public.memberships where tenant_id = p_tenant and user_id = p_user and active) then return; end if;
  select in_app, email into a, m from public.notification_prefs where user_id = p_user and tenant_id = p_tenant and kind = p_kind;
  a := coalesce(a, true); m := coalesce(m, false);
  if a or m then insert into public.notifications (tenant_id, user_id, kind, title, link, read_at, email_state) values (p_tenant, p_user, p_kind, p_title, p_link, case when a then null else now() end, case when m then 'pending' else 'none' end); end if;
end $$;
create or replace function app.notify_roles(p_tenant uuid, p_roles public.app_role[], p_kind text, p_title text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid; begin for u in select user_id from public.memberships where tenant_id = p_tenant and active and role = any (p_roles) loop perform app.notify(p_tenant, u, p_kind, p_title, p_link); end loop; end $$;
create or replace function public.mark_notifications_read(p_id uuid default null) returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and tenant_id = app.tenant_id() and read_at is null and (p_id is null or id = p_id) $$;
create or replace function public.set_notification_pref(p_kind text, p_in_app boolean, p_email boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if app.tenant_id() is null then raise exception 'no active workspace' using errcode = '42501'; end if;
  if not (p_kind = any (app.notification_kinds())) then raise exception 'unknown notification kind'; end if;
  insert into public.notification_prefs values (auth.uid(), app.tenant_id(), p_kind, p_in_app, p_email) on conflict (user_id, tenant_id, kind) do update set in_app = excluded.in_app, email = excluded.email;
end $$;
create or replace function public.claim_notification_emails(p_limit int default 25) returns table (id uuid, email text, title text, link text)
language plpgsql security definer set search_path = '' as $$
begin
  return query with due as (select n.id from public.notifications n where n.email_state = 'pending' and n.email_attempts < 5 and n.created_at > now() - interval '2 days' order by n.created_at limit least(p_limit, 100) for update skip locked),
    upd as (update public.notifications n set email_attempts = n.email_attempts + 1 from due where n.id = due.id returning n.id, n.user_id, n.title, n.link)
  select upd.id, u.email::text, upd.title, upd.link from upd join auth.users u on u.id = upd.user_id;
end $$;
create or replace function public.record_email_result(p_id uuid, p_ok boolean) returns void language sql security definer set search_path = '' as $$
  update public.notifications set email_state = case when p_ok then 'sent' when email_attempts >= 5 then 'failed' else 'pending' end where id = p_id and email_state = 'pending' $$;

create or replace function app.notify_from_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.app_role; who uuid;
begin
  if tg_table_name = 'approvals' then
    if new.status in ('pending','pending_second') and (tg_op = 'INSERT' or old.status <> new.status) then
      r := case when new.status = 'pending' then new.required_role else new.second_role end;
      perform app.notify_roles(new.tenant_id, case when r = 'manager' then array['manager','owner']::public.app_role[] else array['owner']::public.app_role[] end, 'approval', 'An approval is waiting for you', '/app/approvals');
    elsif tg_op = 'UPDATE' and new.status in ('approved','rejected') and old.status <> new.status then
      perform app.notify(new.tenant_id, new.requested_by, 'decision', 'Your approval request was ' || new.status, case when new.subject = 'sales_order' then '/app/sales/' || new.subject_id else '/app/purchasing' end);
    end if;
  elsif tg_table_name = 'leave_requests' then
    if tg_op = 'INSERT' then perform app.notify_roles(new.tenant_id, array['owner','manager']::public.app_role[], 'leave', 'A leave request needs a decision', '/app/people');
    elsif new.status <> old.status then select user_id into who from public.employees where id = new.employee_id; perform app.notify(new.tenant_id, who, 'leave', 'Your leave request was ' || new.status, '/app/people'); end if;
  elsif tg_table_name = 'purchase_requests' then
    perform app.notify_roles(new.tenant_id, array['purchasing','manager']::public.app_role[], 'stock', 'Purchase request ' || new.number || ' needs a decision', '/app/purchasing');
  end if;
  return null;
end $$;
create trigger notify after insert or update on public.approvals for each row execute function app.notify_from_row();
create trigger notify after insert or update on public.leave_requests for each row execute function app.notify_from_row();
create trigger notify after insert on public.purchase_requests for each row execute function app.notify_from_row();

-- ---------------------------------------------------------------- project tasks
create table public.project_tasks (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, project_id uuid not null, title text not null check (length(trim(title)) between 2 and 200),
  assignee uuid, due_on date, status text not null default 'todo' check (status in ('todo','doing','done')), created_by uuid, created_at timestamptz not null default now(), done_at timestamptz,
  foreign key (tenant_id, project_id) references public.projects(tenant_id, id) on delete cascade
);
create or replace function public.add_task(p_project uuid, p_title text, p_assignee uuid default null, p_due date default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); new_id uuid;
begin
  perform app.require_role('owner','manager');
  if not exists (select 1 from public.projects where id = p_project and tenant_id = t and status = 'open') then raise exception 'project is not open'; end if;
  if p_assignee is not null and not exists (select 1 from public.memberships where user_id = p_assignee and tenant_id = t and active) then raise exception 'assign the task to an active team member'; end if;
  insert into public.project_tasks (tenant_id, project_id, title, assignee, due_on, created_by) values (t, p_project, trim(p_title), p_assignee, p_due, auth.uid()) returning project_tasks.id into new_id;
  perform app.notify(t, p_assignee, 'task', 'You were assigned: ' || trim(p_title), '/app/projects/' || p_project);
  return new_id;
end $$;
create or replace function public.set_task(p_task uuid, p_status text, p_assignee uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.project_tasks;
begin
  perform app.require_writable();
  select * into k from public.project_tasks where id = p_task and tenant_id = app.tenant_id() for update;
  if k.id is null then raise exception 'task not found'; end if;
  if not app.has_role('owner','manager') and k.assignee is distinct from auth.uid() then raise exception 'only the assignee or a manager can change this task' using errcode = '42501'; end if;
  if p_assignee is not null and p_assignee is distinct from k.assignee then
    if not app.has_role('owner','manager') then raise exception 'only a manager can reassign' using errcode = '42501'; end if;
    if not exists (select 1 from public.memberships where user_id = p_assignee and tenant_id = k.tenant_id and active) then raise exception 'assign the task to an active team member'; end if;
    perform app.notify(k.tenant_id, p_assignee, 'task', 'You were assigned: ' || k.title, '/app/projects/' || k.project_id);
  end if;
  update public.project_tasks set status = p_status, assignee = coalesce(p_assignee, assignee), done_at = case when p_status = 'done' then now() end where id = k.id;
end $$;

-- ---------------------------------------------------------------- departments, attendance, rosters, checklists
create table public.departments (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, name text not null check (length(trim(name)) between 2 and 60), unique (tenant_id, name), unique (tenant_id, id));
alter table public.employees add column department_id uuid;
alter table public.employees add foreign key (tenant_id, department_id) references public.departments(tenant_id, id);
create or replace function public.add_department(p_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid; begin perform app.require_role('owner','manager'); insert into public.departments (tenant_id, name) values (app.tenant_id(), trim(p_name)) returning departments.id into new_id; return new_id; end $$;
create table public.attendance (
  tenant_id uuid not null, employee_id uuid not null, day date not null, status text not null check (status in ('present','half','absent','leave','holiday')), hours numeric(4,2) check (hours between 0 and 24), noted_by uuid,
  primary key (employee_id, day), foreign key (tenant_id, employee_id) references public.employees(tenant_id, id) on delete cascade
);
create table public.shifts (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, employee_id uuid not null, day date not null, starts time not null, ends time not null, note text not null default '',
  unique (employee_id, day, starts), check (starts <> ends), foreign key (tenant_id, employee_id) references public.employees(tenant_id, id) on delete cascade
);
create or replace function public.mark_attendance(p_rows jsonb) returns int  -- [{code, day, status, hours?}]
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); r jsonb; e public.employees; n int := 0;
begin
  perform app.require_role('owner','manager');
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1; select * into e from public.employees where tenant_id = t and lower(code) = lower(trim(r->>'code'));
    if e.id is null then raise exception 'row %: employee "%" not found', n, r->>'code'; end if;
    if (r->>'day')::date > current_date then raise exception 'row %: attendance cannot be in the future', n; end if;
    if (r->>'day')::date < e.joined_on or (e.left_on is not null and (r->>'day')::date > e.left_on) then raise exception 'row %: % was not employed on that day', n, e.full_name; end if;
    insert into public.attendance values (t, e.id, (r->>'day')::date, r->>'status', nullif(r->>'hours','')::numeric, auth.uid()) on conflict (employee_id, day) do update set status = excluded.status, hours = excluded.hours, noted_by = excluded.noted_by;
  end loop; return n;
end $$;
create or replace function public.add_shift(p_employee uuid, p_day date, p_starts time, p_ends time, p_note text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); new_id uuid;
begin
  perform app.require_role('owner','manager');
  if exists (select 1 from public.leave_requests where employee_id = p_employee and status = 'approved' and p_day between from_date and to_date) then raise exception 'this person has approved leave on that day'; end if;
  if not exists (select 1 from public.employees where id = p_employee and tenant_id = t and (left_on is null or left_on >= p_day)) then raise exception 'choose a current employee'; end if;
  insert into public.shifts (tenant_id, employee_id, day, starts, ends, note) values (t, p_employee, p_day, p_starts, p_ends, coalesce(p_note,'')) returning shifts.id into new_id; return new_id;
end $$;
create or replace function public.remove_shift(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$ begin perform app.require_role('owner','manager'); delete from public.shifts where id = p_id and tenant_id = app.tenant_id(); end $$;
create table public.checklist_items (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null, employee_id uuid not null, phase text not null check (phase in ('joining','exit')), title text not null check (length(trim(title)) between 2 and 200),
  done_at timestamptz, done_by uuid, foreign key (tenant_id, employee_id) references public.employees(tenant_id, id) on delete cascade
);
create or replace function app.seed_checklists() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.checklist_items (tenant_id, employee_id, phase, title) select new.tenant_id, new.id, 'joining', x from unnest(array['Collect identity and address documents','Sign the employment contract','Link a login and role','Hand over equipment']) x;
  elsif old.left_on is null and new.left_on is not null then
    insert into public.checklist_items (tenant_id, employee_id, phase, title) select new.tenant_id, new.id, 'exit', x from unnest(array['Final settlement agreed','Handover of open work']) x;
    insert into public.checklist_items (tenant_id, employee_id, phase, title) select new.tenant_id, new.id, 'exit', 'Return ' || a.tag || ' ' || a.name from public.assets a where a.assigned_employee_id = new.id and a.status <> 'disposed';
    -- open tasks go back to the pool so nothing is stranded
    update public.project_tasks set assignee = null where tenant_id = new.tenant_id and assignee = new.user_id and status <> 'done';
  end if; return null;
end $$;
create trigger seed_checklists after insert or update of left_on on public.employees for each row execute function app.seed_checklists();
create or replace function public.tick_checklist(p_id uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager');
  update public.checklist_items set done_at = case when p_done then now() end, done_by = case when p_done then auth.uid() end where id = p_id and tenant_id = app.tenant_id();
  if not found then raise exception 'item not found'; end if;
end $$;
create or replace function public.add_checklist_item(p_employee uuid, p_phase text, p_title text) returns void
language plpgsql security definer set search_path = '' as $$ begin perform app.require_role('owner','manager'); insert into public.checklist_items (tenant_id, employee_id, phase, title) values (app.tenant_id(), p_employee, p_phase, trim(p_title)); end $$;
do $$ declare t text; begin
  foreach t in array array['attendance','shifts','checklist_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy people_read on public.%I for select to authenticated using (tenant_id = (select app.tenant_id()) and ((select app.has_role(''owner'',''manager'')) or exists (select 1 from public.employees e where e.id = employee_id and e.user_id = (select auth.uid()))))', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['departments','project_tasks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy tenant_read on public.%I for select to authenticated using (tenant_id = (select app.tenant_id()))', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
alter table public.expenses enable row level security;
create policy expenses_read on public.expenses for select to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_role('owner','manager','accountant','viewer')));
grant select on public.expenses to authenticated;

-- ---------------------------------------------------------------- attachments (kept in the database so backups and isolation cover them)
create table public.attachments (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
  entity text not null check (entity in ('customer','supplier','item','sales_order','purchase_order','invoice','project','employee','asset','expense')), entity_id uuid not null,
  name text not null check (length(name) between 1 and 150 and name !~ '[/\\[:cntrl:]]'), mime text not null, size int not null check (size between 1 and 3145728), content bytea not null,
  uploaded_by uuid, created_at timestamptz not null default now(), removed_at timestamptz
);
create index on public.attachments (tenant_id, entity, entity_id);
alter table public.attachments enable row level security;
create policy attachments_read on public.attachments for select to authenticated using (tenant_id = (select app.tenant_id()) and removed_at is null and case
  when entity = 'employee' then (select app.has_role('owner','manager')) when entity in ('invoice','expense') then (select app.has_role('owner','manager','accountant','viewer','sales')) else true end);
grant select on public.attachments to authenticated;
create or replace function public.add_attachment(p_entity text, p_id uuid, p_name text, p_mime text, p_base64 text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); b bytea; new_id uuid; tab text; ok boolean;
begin
  perform app.require_role('owner','manager','sales','purchasing','warehouse','accountant');
  if p_entity = 'employee' then perform app.require_role('owner','manager'); end if;
  if p_entity in ('invoice','expense') then perform app.require_role('owner','manager','accountant'); end if;
  tab := case p_entity when 'customer' then 'customers' when 'supplier' then 'suppliers' when 'item' then 'items' when 'sales_order' then 'sales_orders' when 'purchase_order' then 'purchase_orders' when 'invoice' then 'invoices' when 'project' then 'projects' when 'employee' then 'employees' when 'asset' then 'assets' when 'expense' then 'expenses' end;
  if tab is null then raise exception 'unknown record type'; end if;
  execute format('select exists (select 1 from public.%I where id = $1 and tenant_id = $2)', tab) into ok using p_id, t;
  if not ok then raise exception 'record not found'; end if;
  if p_mime not in ('application/pdf','image/png','image/jpeg','image/webp','text/csv','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') then raise exception 'this file type is not allowed'; end if;
  b := decode(p_base64, 'base64');
  if length(b) > 3145728 then raise exception 'files can be up to 3 MB'; end if;
  if coalesce((select sum(size) from public.attachments where tenant_id = t and removed_at is null), 0) + length(b) > 209715200 then raise exception 'this workspace has used its 200 MB of attachments' using errcode = '53400'; end if;
  insert into public.attachments (tenant_id, entity, entity_id, name, mime, size, content, uploaded_by) values (t, p_entity, p_id, p_name, p_mime, length(b), b, auth.uid()) returning attachments.id into new_id;
  return new_id;
end $$;
create or replace function public.read_attachment(p_id uuid) returns table (name text, mime text, base64 text) language sql stable security invoker set search_path = '' as $$
  select name, mime, encode(content, 'base64') from public.attachments where id = p_id $$;
create or replace function public.remove_attachment(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','sales','purchasing','warehouse','accountant');
  update public.attachments set removed_at = now(), content = '\x00', size = 1 where id = p_id and tenant_id = app.tenant_id() and removed_at is null and (uploaded_by = auth.uid() or app.has_role('owner','manager'));
  if not found then raise exception 'only the uploader or a manager can remove this file' using errcode = '42501'; end if;
end $$;

-- ---------------------------------------------------------------- saved views (personal)
create table public.saved_views (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, user_id uuid not null, page text not null check (page ~ '^/app/[a-z/]{2,40}$'), name text not null check (length(trim(name)) between 1 and 40), query text not null check (length(query) <= 500), unique (tenant_id, user_id, page, name));
alter table public.saved_views enable row level security;
create policy own on public.saved_views for all to authenticated using (user_id = (select auth.uid()) and tenant_id = (select app.tenant_id())) with check (user_id = (select auth.uid()) and tenant_id = (select app.tenant_id()));
grant select, insert, delete on public.saved_views to authenticated;

-- ================================================================ platform operations
alter table public.platform_admins add column duty text not null default 'owner' check (duty in ('owner','billing','support'));
create or replace function app.require_duty(variadic p text[]) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'platform admins only' using errcode = '42501'; end if;
  if not exists (select 1 from public.platform_admins where user_id = auth.uid() and (duty = 'owner' or duty = any (p))) then raise exception 'your platform role does not allow this' using errcode = '42501'; end if;
end $$;
create or replace function public.my_platform_duty() returns text language sql stable security definer set search_path = '' as $$ select duty from public.platform_admins where user_id = auth.uid() and app.is_platform_admin() $$;
create or replace function public.admin_set_tenant_status(p_tenant uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_duty('billing');
  if p_status not in ('trial','active','past_due','suspended','cancelled') then raise exception 'bad status'; end if;
  if p_note is null or length(trim(p_note)) < 3 then raise exception 'a note is required'; end if;
  update public.tenants set status = p_status, past_due_since = case when p_status = 'past_due' then coalesce(past_due_since, now()) end where id = p_tenant;
  insert into public.subscription_events (tenant_id, kind, note) values (p_tenant, case p_status when 'suspended' then 'suspended' when 'cancelled' then 'cancelled' when 'past_due' then 'payment_failed' else 'reactivated' end, trim(p_note));
end $$;
create or replace function public.admin_staff() returns table (user_id uuid, email text, duty text) language plpgsql stable security definer set search_path = '' as $$
begin perform app.require_duty('owner'); return query select a.user_id, u.email::text, a.duty from public.platform_admins a join auth.users u on u.id = a.user_id order by 2; end $$;
create or replace function public.admin_set_staff(p_email text, p_duty text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  perform app.require_duty('owner'); select id into u from auth.users where lower(email) = lower(trim(p_email));
  if u is null then raise exception 'no account with that email'; end if;
  if u = auth.uid() then raise exception 'you cannot change your own platform role'; end if;
  if p_duty = 'none' then delete from public.platform_admins where user_id = u; else insert into public.platform_admins values (u, p_duty) on conflict (user_id) do update set duty = excluded.duty; end if;
end $$;
create or replace function public.admin_billing_events(p_limit int default 100) returns table (at timestamptz, tenant text, kind text, plan text, ref text, note text) language plpgsql stable security definer set search_path = '' as $$
begin perform app.require_duty('billing'); return query select e.created_at, t.name, e.kind, e.plan_code, e.provider_ref, e.note from public.subscription_events e join public.tenants t on t.id = e.tenant_id order by e.created_at desc limit least(p_limit, 500); end $$;
-- failed background work, without showing payloads
create or replace function public.admin_failed_jobs() returns table (id uuid, job text, tenant text, what text, attempts int, error text, at timestamptz) language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_duty('support');
  return query select d.id, 'webhook', t.name, d.event_type, d.attempts, coalesce(d.last_error, d.last_status::text), d.created_at from public.webhook_deliveries d join public.tenants t on t.id = d.tenant_id where d.status = 'dead'
    union all select n.id, 'email', t.name, n.kind, n.email_attempts, 'delivery failed', n.created_at from public.notifications n join public.tenants t on t.id = n.tenant_id where n.email_state = 'failed' order by 7 desc limit 200;
end $$;
create or replace function public.admin_retry_job(p_job text, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_duty('support');
  if p_job = 'webhook' then update public.webhook_deliveries set status = 'pending', attempts = 0, next_attempt_at = now() where id = p_id and status = 'dead';
  else update public.notifications set email_state = 'pending', email_attempts = 0, created_at = now() where id = p_id and email_state = 'failed'; end if;
  if not found then raise exception 'job is no longer failed'; end if;
end $$;

-- coupons: the discount itself is a Razorpay offer; here we decide who may use it
create table public.coupons (code text primary key check (code ~ '^[A-Z0-9]{3,20}$'), description text not null, provider_offer_id text not null, plan_code text references public.plans(code), valid_until date not null, max_uses int not null check (max_uses > 0), uses int not null default 0, active boolean not null default true, check (uses <= max_uses));
create table public.coupon_uses (code text not null references public.coupons(code), tenant_id uuid not null references public.tenants(id) on delete cascade, at timestamptz not null default now(), primary key (code, tenant_id));
alter table public.coupons enable row level security; alter table public.coupon_uses enable row level security;
create or replace function public.admin_coupons() returns setof public.coupons language plpgsql stable security definer set search_path = '' as $$ begin perform app.require_duty('billing'); return query select * from public.coupons order by valid_until desc; end $$;
create or replace function public.admin_save_coupon(p_code text, p_description text, p_offer text, p_plan text, p_until date, p_max int) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.require_duty('billing'); insert into public.coupons (code, description, provider_offer_id, plan_code, valid_until, max_uses) values (upper(trim(p_code)), trim(p_description), trim(p_offer), nullif(p_plan,''), p_until, p_max); end $$;
create or replace function public.admin_end_coupon(p_code text) returns void language plpgsql security definer set search_path = '' as $$ begin perform app.require_duty('billing'); update public.coupons set active = false where code = p_code; end $$;
create or replace function public.redeem_coupon(p_code text, p_plan text) returns text language plpgsql security definer set search_path = '' as $$
declare c public.coupons; t uuid := app.tenant_id();
begin
  if not app.has_role('owner') then raise exception 'only the owner can manage billing' using errcode = '42501'; end if;
  select * into c from public.coupons where code = upper(trim(p_code)) for update;
  if c.code is null or not c.active or c.valid_until < current_date then raise exception 'this coupon is not valid'; end if;
  if c.plan_code is not null and c.plan_code <> p_plan then raise exception 'this coupon is for the % plan', c.plan_code; end if;
  if not exists (select 1 from public.coupon_uses where code = c.code and tenant_id = t) then
    if c.uses >= c.max_uses then raise exception 'this coupon has been fully used'; end if;
    insert into public.coupon_uses (code, tenant_id) values (c.code, t); update public.coupons set uses = uses + 1 where code = c.code;
  end if;
  return c.provider_offer_id;
end $$;

-- support access: off by default, granted by the customer's owner, short, logged, and limited to diagnostics
create table public.support_grants (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade, reason text not null, granted_by uuid not null, created_at timestamptz not null default now(), expires_at timestamptz not null, revoked_at timestamptz);
alter table public.support_grants enable row level security;
create policy grants_read on public.support_grants for select to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_role('owner')));
grant select on public.support_grants to authenticated;
create trigger audit after insert or update on public.support_grants for each row execute function app.audit();
create or replace function public.grant_support(p_reason text, p_hours int) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_role('owner') then raise exception 'only the owner can allow support access' using errcode = '42501'; end if;
  if length(trim(coalesce(p_reason,''))) < 5 then raise exception 'say what support should look at'; end if;
  if p_hours not between 1 and 72 then raise exception 'support access lasts 1 to 72 hours'; end if;
  insert into public.support_grants (tenant_id, reason, granted_by, expires_at) values (app.tenant_id(), trim(p_reason), auth.uid(), now() + make_interval(hours => p_hours));
end $$;
create or replace function public.revoke_support() returns void language plpgsql security definer set search_path = '' as $$
begin if not app.has_role('owner') then raise exception 'only the owner can do this' using errcode = '42501'; end if; update public.support_grants set revoked_at = now() where tenant_id = app.tenant_id() and revoked_at is null and expires_at > now(); end $$;
create or replace function public.support_view(p_tenant uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.support_grants;
begin
  perform app.require_duty('support');
  select * into g from public.support_grants where tenant_id = p_tenant and revoked_at is null and expires_at > now() order by expires_at desc limit 1;
  if g.id is null then raise exception 'the customer has not allowed support access' using errcode = '42501'; end if;
  insert into public.audit_log (tenant_id, actor, action, table_name, row_id) values (p_tenant, auth.uid(), 'SUPPORT_VIEW', 'support_grants', g.id::text);
  return jsonb_build_object('reason', g.reason, 'expires_at', g.expires_at,
    'counts', jsonb_build_object('customers', (select count(*) from public.customers where tenant_id = p_tenant), 'items', (select count(*) from public.items where tenant_id = p_tenant), 'orders', (select count(*) from public.sales_orders where tenant_id = p_tenant), 'invoices', (select count(*) from public.invoices where tenant_id = p_tenant), 'journals', (select count(*) from public.journal_entries where tenant_id = p_tenant)),
    'books_balance', (select coalesce(sum(debit_paise),0) = coalesce(sum(credit_paise),0) from public.journal_lines where tenant_id = p_tenant),
    'failed_webhooks', (select count(*) from public.webhook_deliveries where tenant_id = p_tenant and status = 'dead'),
    'recent', (select coalesce(jsonb_agg(x), '[]') from (select at, action, table_name from public.audit_log where tenant_id = p_tenant order by id desc limit 20) x));
end $$;

-- announcements and incidents are public information once published
create table public.announcements (id uuid primary key default gen_random_uuid(), title text not null, body text not null default '', starts_at timestamptz not null default now(), ends_at timestamptz not null, created_at timestamptz not null default now(), check (ends_at > starts_at));
create table public.incidents (id uuid primary key default gen_random_uuid(), title text not null, status text not null default 'investigating' check (status in ('investigating','identified','monitoring','resolved')), created_at timestamptz not null default now(), resolved_at timestamptz);
create table public.incident_updates (id uuid primary key default gen_random_uuid(), incident_id uuid not null references public.incidents(id), status text not null, message text not null check (length(trim(message)) >= 3), at timestamptz not null default now());
create table public.policy_pages (slug text primary key check (slug in ('terms','privacy','refunds','dpa')), body text not null check (length(body) between 50 and 100000), approved_by text not null, published_at timestamptz not null default now());
alter table public.announcements enable row level security; alter table public.incidents enable row level security; alter table public.incident_updates enable row level security; alter table public.policy_pages enable row level security;
create policy pub on public.announcements for select to anon, authenticated using (now() between starts_at and ends_at);
create policy pub on public.incidents for select to anon, authenticated using (true);
create policy pub on public.incident_updates for select to anon, authenticated using (true);
create policy pub on public.policy_pages for select to anon, authenticated using (true);
grant select on public.announcements, public.incidents, public.incident_updates, public.policy_pages to anon, authenticated;
create or replace function public.admin_announce(p_title text, p_body text, p_until timestamptz) returns void language plpgsql security definer set search_path = '' as $$ begin perform app.require_duty('support'); insert into public.announcements (title, body, ends_at) values (trim(p_title), coalesce(p_body,''), p_until); end $$;
create or replace function public.admin_end_announcement(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$ begin perform app.require_duty('support'); update public.announcements set ends_at = greatest(now(), starts_at + interval '1 second') where id = p_id; end $$;
create or replace function public.admin_incident(p_id uuid, p_title text, p_status text, p_message text) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := p_id;
begin
  perform app.require_duty('support');
  if i is null then insert into public.incidents (title, status) values (trim(p_title), p_status) returning id into i; else update public.incidents set status = p_status, resolved_at = case when p_status = 'resolved' then now() end where id = i; end if;
  insert into public.incident_updates (incident_id, status, message) values (i, p_status, trim(p_message)); return i;
end $$;
create or replace function public.admin_publish_policy(p_slug text, p_body text, p_approved_by text) returns void language plpgsql security definer set search_path = '' as $$
begin perform app.require_duty('owner'); if length(trim(coalesce(p_approved_by,''))) < 3 then raise exception 'name the person who approved this text'; end if;
  insert into public.policy_pages (slug, body, approved_by) values (p_slug, p_body, trim(p_approved_by)) on conflict (slug) do update set body = excluded.body, approved_by = excluded.approved_by, published_at = now(); end $$;

-- demo requests and contact messages from the public site
create table public.leads (id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('demo','contact')), name text not null, email text not null, company text not null default '', message text not null default '', handled_at timestamptz, created_at timestamptz not null default now());
alter table public.leads enable row level security;
create or replace function public.submit_lead(p_kind text, p_name text, p_email text, p_company text, p_message text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if length(trim(coalesce(p_name,''))) not between 2 and 100 then raise exception 'enter your name'; end if;
  if lower(trim(coalesce(p_email,''))) !~ '^[^\s@]{1,64}@[^\s@]+\.[^\s@]+$' or length(p_email) > 200 then raise exception 'enter a valid email'; end if;
  if length(coalesce(p_message,'')) > 2000 or length(coalesce(p_company,'')) > 150 then raise exception 'that message is too long'; end if;
  if (select count(*) from public.leads where email = lower(trim(p_email)) and created_at > now() - interval '1 day') >= 3 or (select count(*) from public.leads where created_at > now() - interval '1 hour') >= 200 then raise exception 'we already have your message and will reply soon'; end if;
  insert into public.leads (kind, name, email, company, message) values (p_kind, trim(p_name), lower(trim(p_email)), trim(coalesce(p_company,'')), trim(coalesce(p_message,'')));
end $$;
create or replace function public.admin_leads() returns setof public.leads language plpgsql stable security definer set search_path = '' as $$ begin perform app.require_duty('support','billing'); return query select * from public.leads order by handled_at nulls first, created_at desc limit 200; end $$;
create or replace function public.admin_handle_lead(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$ begin perform app.require_duty('support','billing'); update public.leads set handled_at = now() where id = p_id; end $$;

-- ---------------------------------------------------------------- closing an account: read-only at once, export stays open, platform finishes it after 30 days
alter table public.tenants add column closing_at timestamptz;
create or replace function app.require_writable() returns void
language plpgsql stable security definer set search_path = '' as $$
declare t public.tenants;
begin
  select * into t from public.tenants where id = app.tenant_id();
  if t.id is null then raise exception 'no active workspace' using errcode = '42501'; end if;
  if t.closing_at is not null then raise exception 'workspace is closing and read-only' using errcode = '42501'; end if;
  if t.status in ('suspended','cancelled') then raise exception 'workspace is %', t.status using errcode = '42501'; end if;
  if t.status = 'trial' and t.trial_ends_at < now() then raise exception 'trial expired: choose a plan' using errcode = '42501'; end if;
  if t.status = 'past_due' and t.past_due_since < now() - interval '7 days' then raise exception 'payment overdue: update billing to continue' using errcode = '42501'; end if;
end $$;
create or replace function public.close_workspace(p_confirm_name text) returns void language plpgsql security definer set search_path = '' as $$
declare t public.tenants;
begin
  if not app.has_role('owner') then raise exception 'only the owner can close the workspace' using errcode = '42501'; end if;
  select * into t from public.tenants where id = app.tenant_id() for update;
  if trim(p_confirm_name) is distinct from t.name then raise exception 'type the company name exactly to confirm'; end if;
  update public.tenants set closing_at = now() + interval '30 days' where id = t.id and closing_at is null;
  insert into public.subscription_events (tenant_id, kind, note) values (t.id, 'cancelled', 'closure requested by owner; data kept 30 days');
end $$;
create or replace function public.keep_workspace() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_role('owner') then raise exception 'only the owner can do this' using errcode = '42501'; end if;
  update public.tenants set closing_at = null where id = app.tenant_id() and closing_at is not null;
  insert into public.subscription_events (tenant_id, kind, note) values (app.tenant_id(), 'reactivated', 'closure cancelled by owner');
end $$;
drop function public.admin_list_tenants();
create function public.admin_list_tenants()
returns table (id uuid, name text, plan_code text, status text, trial_ends_at timestamptz, members bigint, created_at timestamptz, closing_at timestamptz, support_until timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then raise exception 'platform admins only' using errcode = '42501'; end if;
  return query select t.id, t.name, t.plan_code, t.status, t.trial_ends_at, (select count(*) from public.memberships m where m.tenant_id = t.id and m.active), t.created_at, t.closing_at,
    (select max(g.expires_at) from public.support_grants g where g.tenant_id = t.id and g.revoked_at is null and g.expires_at > now()) from public.tenants t order by t.created_at desc;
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
grant execute on function public.submit_lead(text,text,text,text,text) to anon;
revoke execute on function public.claim_notification_emails(int), public.record_email_result(uuid,boolean) from authenticated;
grant execute on function public.claim_notification_emails(int), public.record_email_result(uuid,boolean) to service_role;
