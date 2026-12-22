-- Per-company limit overrides and platform incidents. Platform tables: no tenant data, reached only through platform-staff checks.
create table company_limit_overrides (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id),
  kind text not null check (kind in ('users','plants','items')), max_value int not null check (max_value >= 0), reason text not null,
  expires_at timestamptz, created_by uuid references users(id), created_at timestamptz not null default now(), revoked_at timestamptz, revoked_by uuid references users(id));
create unique index limit_override_current on company_limit_overrides(company_id, kind) where revoked_at is null;
create table platform_incidents (id uuid primary key default gen_random_uuid(), number bigint generated always as identity,
  title text not null, severity text not null check (severity in ('minor','major','critical')),
  status text not null default 'investigating' check (status in ('investigating','identified','monitoring','resolved')),
  affected text not null, public boolean not null default false, created_by uuid references users(id),
  started_at timestamptz not null default now(), resolved_at timestamptz, check ((status = 'resolved') = (resolved_at is not null)));
create table incident_updates (id uuid primary key default gen_random_uuid(), incident_id uuid not null references platform_incidents(id) on delete cascade,
  status text not null check (status in ('investigating','identified','monitoring','resolved')), body text not null, by_user uuid references users(id), at timestamptz not null default now());
create index incident_updates_i on incident_updates(incident_id, at);
grant select, insert, update, delete on company_limit_overrides, platform_incidents, incident_updates to mfg_app;
revoke update, delete on incident_updates from mfg_app;
