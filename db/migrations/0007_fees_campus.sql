create table fee_heads (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), code text not null, name text not null,
  kind text not null default 'tuition' check (kind in ('tuition','exam','hostel','transport','library','other')), created_at timestamptz not null default now(), unique (id, tenant_id), unique (tenant_id, code));
create table fee_plans (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), programme_id uuid not null, batch_id uuid, term_no int not null, name text not null,
  created_at timestamptz not null default now(), unique (id, tenant_id), unique (tenant_id, programme_id, batch_id, term_no), foreign key (programme_id, tenant_id) references programmes(id, tenant_id), foreign key (batch_id, tenant_id) references batches(id, tenant_id));
create table fee_plan_items (tenant_id uuid not null references tenants(id), plan_id uuid not null, head_id uuid not null, amount_minor bigint not null check (amount_minor > 0), primary key (plan_id, head_id),
  foreign key (plan_id, tenant_id) references fee_plans(id, tenant_id), foreign key (head_id, tenant_id) references fee_heads(id, tenant_id));
create table scholarships (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, term_id uuid, name text not null,
  kind text not null check (kind in ('scholarship','concession','sponsor')), amount_minor bigint not null check (amount_minor > 0), sponsor_name text,
  status text not null default 'requested' check (status in ('requested','approved','rejected','revoked')), requested_by uuid references users(id), decided_by uuid references users(id), decision_reason text, decided_at timestamptz,
  created_at timestamptz not null default now(), unique (id, tenant_id), foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (term_id, tenant_id) references terms(id, tenant_id));
create table fee_payments (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, term_id uuid, amount_minor bigint not null check (amount_minor > 0),
  method text not null check (method in ('online','cash','cheque','bank_transfer')), status text not null check (status in ('created','succeeded','failed','refunded','partially_refunded')),
  provider_order_id text, provider_payment_id text, receipt_no text unique, reference text, reconciled boolean not null default false, reconciliation_ref text, refunded_minor bigint not null default 0, failure_reason text,
  recorded_by uuid references users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (id, tenant_id),
  foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (term_id, tenant_id) references terms(id, tenant_id));
create unique index fee_payments_order on fee_payments(provider_order_id) where provider_order_id is not null;
create unique index fee_payments_pid on fee_payments(provider_payment_id) where provider_payment_id is not null;
create sequence receipt_seq;
create table fee_ledger (id bigserial primary key, tenant_id uuid not null references tenants(id), student_id uuid not null, term_id uuid,
  kind text not null check (kind in ('demand','adjustment','concession','scholarship_award','payment','refund','sponsor_receipt')), amount_minor bigint not null,
  head_id uuid, payment_id uuid, scholarship_id uuid, due_on date, note text, reason text, created_by uuid references users(id), at timestamptz not null default now(),
  check ((kind = 'adjustment') or amount_minor > 0), check (kind <> 'adjustment' or reason is not null), foreign key (student_id, tenant_id) references students(id, tenant_id));
create index fee_ledger_student on fee_ledger(tenant_id, student_id);
create trigger fee_ledger_ro before update or delete on fee_ledger for each row execute function deny_change();
create unique index fee_ledger_payment_once on fee_ledger(payment_id, kind) where kind = 'payment';
create unique index fee_ledger_scholarship_once on fee_ledger(scholarship_id, kind) where kind in ('scholarship_award','concession') and scholarship_id is not null;
create table refunds (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), payment_id uuid not null, amount_minor bigint not null check (amount_minor > 0), reason text not null,
  status text not null default 'requested' check (status in ('requested','approved','rejected','processed')), requested_by uuid references users(id), decided_by uuid references users(id), decision_reason text,
  provider_refund_id text, created_at timestamptz not null default now(), unique (id, tenant_id), foreign key (payment_id, tenant_id) references fee_payments(id, tenant_id));
create table library_items (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), accession_no text not null, title text not null, author text, isbn text,
  copies int not null default 1 check (copies >= 0), available int not null default 1 check (available >= 0), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1,
  unique (id, tenant_id), unique (tenant_id, accession_no), check (available <= copies));
create table hostel_rooms (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), block text not null, room_no text not null, capacity int not null check (capacity > 0),
  occupied int not null default 0 check (occupied >= 0), monthly_fee_minor bigint not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1,
  unique (id, tenant_id), unique (tenant_id, block, room_no), check (occupied <= capacity));
