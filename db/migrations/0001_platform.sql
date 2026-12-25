create extension if not exists btree_gist;
create extension if not exists citext;
create function app_tenant() returns uuid language sql stable as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;
create function app_user() returns uuid language sql stable as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create function app_platform() returns boolean language sql stable as $$ select coalesce(current_setting('app.platform', true), '') = 'on' $$;
create function app_system() returns boolean language sql stable as $$ select coalesce(current_setting('app.system', true), '') = 'on' $$;
create function touch_row() returns trigger language plpgsql as $$ begin new.updated_at := now(); new.version := old.version + 1; return new; end $$;
create function deny_change() returns trigger language plpgsql as $$ begin raise exception '% is append-only', tg_table_name using errcode = '42501'; end $$;

create table users (
  id uuid primary key default gen_random_uuid(), email citext not null unique, full_name text not null, phone text,
  password_hash text not null, email_verified_at timestamptz,
  platform_role text check (platform_role in ('owner','billing','support','tech')),
  totp_secret text, totp_enabled boolean not null default false, recovery_codes text[] not null default '{}',
  status text not null default 'active' check (status in ('active','disabled')),
  failed_logins int not null default 0, locked_until timestamptz, notify_email boolean not null default true, last_login_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1);
create trigger users_touch before update on users for each row execute function touch_row();
create table sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade, token_hash text not null unique,
  tenant_id uuid, mfa_ok boolean not null default false, ip text, user_agent text,
  created_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), expires_at timestamptz not null, revoked_at timestamptz, revoked_reason text);
create index sessions_user_idx on sessions(user_id) where revoked_at is null;
create table user_tokens (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('verify_email','reset_password','mfa_login')), token_hash text not null unique,
  expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null default now());
create table plans (id uuid primary key default gen_random_uuid(), code text not null unique, name text not null, description text, active boolean not null default true, sort int not null default 0);
create table plan_versions (
  id uuid primary key default gen_random_uuid(), plan_id uuid not null references plans(id), version int not null, effective_from date not null,
  price_month_minor bigint not null check (price_month_minor >= 0), price_year_minor bigint not null check (price_year_minor >= 0),
  max_students int not null, max_users int not null, max_campuses int not null, max_storage_mb int not null, features text[] not null default '{}', unique (plan_id, version));
create table tenants (
  id uuid primary key default gen_random_uuid(), slug citext not null unique, name text not null, legal_name text, gstin text, address text, city text, state text,
  country text not null default 'IN', timezone text not null default 'Asia/Kolkata', currency text not null default 'INR',
  status text not null default 'trial' check (status in ('trial','active','past_due','suspended','cancelled','closed')), suspended_reason text,
  setup jsonb not null default '{}', branding jsonb not null default '{}', created_by uuid references users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, closed_at timestamptz);
create trigger tenants_touch before update on tenants for each row execute function touch_row();
create table subscriptions (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), plan_version_id uuid not null references plan_versions(id),
  interval text not null check (interval in ('month','year')), status text not null check (status in ('trialing','active','past_due','grace','cancelled','expired')),
  trial_ends_at timestamptz, current_period_start timestamptz, current_period_end timestamptz, grace_ends_at timestamptz,
  cancel_at_period_end boolean not null default false, cancel_reason text, pending_plan_version_id uuid references plan_versions(id), pending_interval text, coupon_code text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1);
create unique index subscriptions_one_live on subscriptions(tenant_id) where status in ('trialing','active','past_due','grace');
create trigger subs_touch before update on subscriptions for each row execute function touch_row();
create table coupons (code citext primary key, percent_off int check (percent_off between 1 and 100), amount_off_minor bigint check (amount_off_minor > 0),
  max_redemptions int, redeemed int not null default 0, valid_until date, active boolean not null default true, created_at timestamptz not null default now(),
  check ((percent_off is null) <> (amount_off_minor is null)));
create table platform_invoices (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), subscription_id uuid references subscriptions(id), number text not null unique,
  plan_version_id uuid references plan_versions(id), description text not null, period_start date, period_end date,
  subtotal_minor bigint not null, discount_minor bigint not null default 0, tax_minor bigint not null, total_minor bigint not null, currency text not null default 'INR',
  status text not null check (status in ('open','paid','failed','void','refunded','disputed')), due_at timestamptz, paid_at timestamptz, created_at timestamptz not null default now());
create sequence platform_invoice_seq;
create table platform_payments (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), invoice_id uuid not null references platform_invoices(id),
  provider text not null, provider_order_id text not null, provider_payment_id text, amount_minor bigint not null,
  status text not null check (status in ('created','pending','succeeded','failed','refunded','disputed')), failure_reason text,
  refunded_minor bigint not null default 0, reconciliation_ref text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (provider, provider_order_id));
create table webhook_events (id uuid primary key default gen_random_uuid(), provider text not null, event_id text not null, event_type text not null, payload jsonb not null default '{}',
  status text not null default 'received' check (status in ('received','processed','failed')), error text, received_at timestamptz not null default now(), processed_at timestamptz, unique (provider, event_id));
create table leads (id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('demo','contact')), name text not null, email citext not null, phone text, organisation text,
  students_estimate int, message text, status text not null default 'new' check (status in ('new','contacted','closed')), created_at timestamptz not null default now());
create table announcements (id uuid primary key default gen_random_uuid(), title text not null, body text not null, audience text not null default 'all' check (audience in ('all','admins','public')),
  published_at timestamptz, expires_at timestamptz, created_by uuid references users(id), created_at timestamptz not null default now());
create table platform_audit (id bigserial primary key, at timestamptz not null default now(), actor_id uuid, actor_label text, tenant_id uuid, action text not null, entity text, entity_id text, reason text, detail jsonb not null default '{}');
create trigger platform_audit_ro before update or delete on platform_audit for each row execute function deny_change();
create table support_access (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), requested_by uuid not null references users(id), reason text not null,
  status text not null default 'requested' check (status in ('requested','approved','denied','revoked')), approved_by uuid references users(id), expires_at timestamptz, created_at timestamptz not null default now());
create table jobs (id uuid primary key default gen_random_uuid(), kind text not null, tenant_id uuid, payload jsonb not null default '{}', dedupe_key text unique,
  status text not null default 'queued' check (status in ('queued','running','done','failed','dead')), attempts int not null default 0, max_attempts int not null default 5,
  run_at timestamptz not null default now(), locked_until timestamptz, last_error text, created_at timestamptz not null default now(), finished_at timestamptz);
create index jobs_due on jobs(run_at) where status in ('queued','failed');
create table email_outbox (id uuid primary key default gen_random_uuid(), to_email text not null, subject text not null, body_text text not null, body_html text, tenant_id uuid, template text,
  status text not null default 'queued' check (status in ('queued','sent','failed')), attempts int not null default 0, last_error text, provider_id text, created_at timestamptz not null default now(), sent_at timestamptz);
create table idempotency_keys (key text primary key, scope text not null, created_at timestamptz not null default now(), result jsonb);
create table rate_limits (bucket text primary key, hits int not null default 0, window_start timestamptz not null default now());
