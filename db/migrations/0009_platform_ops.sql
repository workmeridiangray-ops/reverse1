create table platform_incidents (id uuid primary key default gen_random_uuid(), title text not null, severity text not null check (severity in ('minor','major','critical')),
  status text not null default 'open' check (status in ('open','investigating','resolved')), owner text, notes text not null default '', tenant_id uuid references tenants(id),
  created_by uuid references users(id), created_at timestamptz not null default now(), resolved_at timestamptz);
create table platform_credits (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), amount_minor bigint not null check (amount_minor > 0), reason text not null,
  created_by uuid references users(id), used_invoice_id uuid references platform_invoices(id), created_at timestamptz not null default now());
