-- enquiries
create table enquiries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  number text not null, customer_id uuid, contact_name text, contact_email text, branch_id uuid,
  subject text not null, details text,
  status text not null default 'new' check (status in ('new','quoted','won','lost')),
  quote_id uuid, lost_reason text,
  created_by uuid, created_at timestamptz not null default now(),
  unique (tenant_id, number), unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references customers(tenant_id, id),
  foreign key (tenant_id, branch_id) references branches(tenant_id, id)
);
-- RFQ and supplier quotation comparison
create table rfqs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  number text not null, request_id uuid, branch_id uuid not null, closes_on date,
  status text not null default 'open' check (status in ('open','awarded','cancelled')),
  awarded_supplier_id uuid, po_id uuid,
  created_by uuid, created_at timestamptz not null default now(),
  unique (tenant_id, number), unique (tenant_id, id),
  foreign key (tenant_id, request_id) references purchase_requests(tenant_id, id),
  foreign key (tenant_id, branch_id) references branches(tenant_id, id)
);
create table rfq_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  rfq_id uuid not null, item_id uuid not null, qty bigint not null check (qty > 0),
  unique (tenant_id, id),
  foreign key (tenant_id, rfq_id) references rfqs(tenant_id, id) on delete cascade,
  foreign key (tenant_id, item_id) references items(tenant_id, id)
);
create table rfq_invites (
  tenant_id uuid not null references tenants(id) on delete cascade,
  rfq_id uuid not null, supplier_id uuid not null, responded_at timestamptz, lead_time_days int, note text,
  primary key (tenant_id, rfq_id, supplier_id),
  foreign key (tenant_id, rfq_id) references rfqs(tenant_id, id) on delete cascade,
  foreign key (tenant_id, supplier_id) references suppliers(tenant_id, id)
);
create table rfq_quotes (
  tenant_id uuid not null references tenants(id) on delete cascade,
  rfq_id uuid not null, supplier_id uuid not null, rfq_line_id uuid not null, unit_cost_paise bigint not null check (unit_cost_paise >= 0),
  primary key (tenant_id, rfq_line_id, supplier_id),
  foreign key (tenant_id, rfq_id, supplier_id) references rfq_invites(tenant_id, rfq_id, supplier_id) on delete cascade,
  foreign key (tenant_id, rfq_line_id) references rfq_lines(tenant_id, id) on delete cascade
);
-- pick / pack steps before dispatch
create table pick_lists (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  order_id uuid not null, number text not null,
  status text not null default 'picking' check (status in ('picking','picked','packed','dispatched','cancelled')),
  packages int, bin_hint text, picked_at timestamptz, packed_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(),
  unique (tenant_id, number), unique (tenant_id, id),
  foreign key (tenant_id, order_id) references sales_orders(tenant_id, id)
);
-- putaway after receipt
create table putaways (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  receipt_id uuid not null, bin_id uuid, status text not null default 'pending' check (status in ('pending','done')),
  done_at timestamptz, done_by uuid,
  unique (tenant_id, receipt_id),
  foreign key (tenant_id, receipt_id) references goods_receipts(tenant_id, id),
  foreign key (tenant_id, bin_id) references bins(tenant_id, id)
);
alter table sales_orders add column replaces_return_id uuid;
-- roster
create table shifts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  employee_id uuid not null, shift_date date not null, starts text not null, ends text not null, branch_id uuid,
  unique (tenant_id, employee_id, shift_date),
  foreign key (tenant_id, employee_id) references employees(tenant_id, id)
);
-- document templates and configuration history
create table doc_templates (
  tenant_id uuid not null references tenants(id) on delete cascade,
  doc_type text not null check (doc_type in ('invoice','quote','purchase_order','delivery_note')),
  header_text text not null default '', footer_text text not null default '', terms_text text not null default '',
  version int not null default 1, updated_by uuid, updated_at timestamptz not null default now(),
  primary key (tenant_id, doc_type)
);
create table config_versions (
  id bigserial primary key,
  tenant_id uuid not null references tenants(id) on delete cascade,
  area text not null, version int not null, snapshot jsonb not null, changed_by uuid, created_at timestamptz not null default now()
);
create table custom_statuses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  entity text not null check (entity in ('enquiry','project_task','asset_ticket')), label text not null, sort int not null default 0,
  status text not null default 'active' check (status in ('active','retired')), unique (tenant_id, entity, label)
);
-- platform incidents
create table incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null, severity text not null check (severity in ('minor','major','critical')),
  status text not null default 'investigating' check (status in ('investigating','identified','monitoring','resolved')),
  owner_user_id uuid references users(id), update_note text, created_at timestamptz not null default now(), resolved_at timestamptz
);
create table deletion_failures (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete set null, object text not null, error text not null, resolved boolean not null default false,
  created_at timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['enquiries','rfqs','rfq_lines','rfq_invites','rfq_quotes','pick_lists','putaways','shifts','doc_templates','config_versions','custom_statuses'] loop
    execute format('alter table %I enable row level security', t); execute format('alter table %I force row level security', t);
    execute format('create policy tenant_only on %I using (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid) with check (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')::uuid)', t);
    execute format('grant select, insert, update, delete on %I to erp_app', t);
  end loop; end $$;
grant select, insert, update, delete on incidents, deletion_failures to erp_app;
grant usage, select on all sequences in schema public to erp_app;
