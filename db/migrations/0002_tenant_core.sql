create table roles (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), key text not null, name text not null, description text,
  permissions text[] not null default '{}', is_system boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1,
  unique (id, tenant_id), unique (tenant_id, key));
create trigger roles_touch before update on roles for each row execute function touch_row();
create table memberships (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), user_id uuid not null references users(id), role_id uuid not null,
  status text not null default 'active' check (status in ('active','suspended','removed')), campus_ids uuid[] not null default '{}', department_id uuid, student_id uuid, guardian_of uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1,
  unique (id, tenant_id), unique (tenant_id, user_id), foreign key (role_id, tenant_id) references roles(id, tenant_id));
create index memberships_user on memberships(user_id);
create trigger memberships_touch before update on memberships for each row execute function touch_row();
create table invitations (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), email citext not null, role_id uuid not null,
  department_id uuid, student_id uuid, guardian_of uuid, token_hash text not null unique, status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  invited_by uuid references users(id), expires_at timestamptz not null, accepted_at timestamptz, created_at timestamptz not null default now(),
  unique (id, tenant_id), foreign key (role_id, tenant_id) references roles(id, tenant_id));
create table audit_log (id bigserial primary key, tenant_id uuid not null references tenants(id), at timestamptz not null default now(), actor_id uuid, actor_name text,
  action text not null, entity text, entity_id text, reason text, detail jsonb not null default '{}');
create index audit_tenant_at on audit_log(tenant_id, at desc);
create trigger audit_ro before update or delete on audit_log for each row execute function deny_change();
create table notifications (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), user_id uuid not null references users(id),
  title text not null, body text, link text, read_at timestamptz, created_at timestamptz not null default now());
create index notifications_user on notifications(user_id, created_at desc);
create table files (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), owner_kind text not null, owner_id uuid not null,
  name text not null, mime text not null, size_bytes bigint not null, sha256 text not null, scan_status text not null default 'clean' check (scan_status in ('pending','clean','rejected')),
  restricted boolean not null default false, uploaded_by uuid references users(id), created_at timestamptz not null default now(), deleted_at timestamptz, unique (id, tenant_id));
create index files_owner on files(tenant_id, owner_kind, owner_id);
create table api_keys (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), name text not null, prefix text not null, key_hash text not null unique,
  scopes text[] not null default '{}', created_by uuid references users(id), last_used_at timestamptz, revoked_at timestamptz, created_at timestamptz not null default now());
create table webhook_endpoints (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), url text not null, secret text not null,
  events text[] not null default '{}', active boolean not null default true, created_at timestamptz not null default now(), unique (id, tenant_id));
create table webhook_deliveries (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), endpoint_id uuid not null, event text not null, payload jsonb not null,
  status text not null default 'queued' check (status in ('queued','delivered','failed','dead')), attempts int not null default 0, response_code int, last_error text,
  next_attempt_at timestamptz not null default now(), created_at timestamptz not null default now(), foreign key (endpoint_id, tenant_id) references webhook_endpoints(id, tenant_id));
create table import_jobs (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), kind text not null check (kind in ('students','courses','historical_marks','opening_balances')),
  filename text not null, status text not null default 'previewed' check (status in ('previewed','committed','failed','cancelled')), total_rows int not null default 0, ok_rows int not null default 0, error_rows int not null default 0,
  rows jsonb not null default '[]', created_by uuid references users(id), committed_at timestamptz, created_at timestamptz not null default now(), unique (id, tenant_id));
create table tenant_payment_config (tenant_id uuid primary key references tenants(id), provider text not null default 'razorpay', key_id text not null, key_secret_enc text not null, webhook_secret_enc text not null, updated_at timestamptz not null default now());
