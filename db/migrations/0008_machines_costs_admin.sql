alter table wo_operations add column machine_id uuid;
alter table wo_operations add constraint wo_ops_machine_fk foreign key (machine_id, company_id) references machines(id, company_id);
alter table items add column putaway_location_id uuid;
alter table items add constraint items_putaway_fk foreign key (putaway_location_id, company_id) references locations(id, company_id);
create table std_cost_versions (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id),
  item_id uuid not null, version int not null, cost_paise bigint not null check (cost_paise >= 0), effective_from date not null default current_date,
  reason text, approved_by uuid, created_at timestamptz not null default now(), unique (item_id, version), foreign key (item_id, company_id) references items(id, company_id));
alter table std_cost_versions enable row level security; alter table std_cost_versions force row level security;
create policy tenant_isolation on std_cost_versions using (company_id = nullif(current_setting('app.company_id', true), '')::uuid) with check (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
create table company_entitlements (company_id uuid primary key references companies(id), extra_users int not null default 0 check (extra_users >= 0), extra_plants int not null default 0 check (extra_plants >= 0), extra_items int not null default 0 check (extra_items >= 0),
  note text, updated_by uuid, updated_at timestamptz not null default now());
create table incidents (id uuid primary key default gen_random_uuid(), title text not null, detail text, severity text not null default 'minor' check (severity in ('minor','major','critical')),
  status text not null default 'open' check (status in ('open','monitoring','resolved')), created_by uuid, created_at timestamptz not null default now(), resolved_at timestamptz);
create table credits (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id), amount_paise bigint not null check (amount_paise > 0),
  reason text not null, applied_invoice_id uuid references platform_invoices(id), created_by uuid, created_at timestamptz not null default now());
create table support_views (id bigserial primary key, access_id uuid not null references support_access(id), staff_id uuid not null, path text not null, at timestamptz not null default now());
grant select, insert, update, delete on std_cost_versions, company_entitlements, incidents, credits, support_views to mfg_app;
grant usage, select on all sequences in schema public to mfg_app;
