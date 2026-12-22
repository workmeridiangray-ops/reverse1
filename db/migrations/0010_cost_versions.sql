-- Versioned standard costs: a draft is rolled up from BOMs, routings and bought-item costs, reviewed, then made the standard.
create table cost_versions (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id),
  number text not null, name text not null, status text not null default 'draft' check (status in ('draft','active','superseded','discarded')),
  buy_basis text not null check (buy_basis in ('standard','average')), revaluation_paise bigint, activation_reason text,
  created_by uuid, created_at timestamptz not null default now(), activated_by uuid, activated_at timestamptz, superseded_at timestamptz,
  unique (company_id, number), unique (id, company_id));
create unique index cost_versions_one_active on cost_versions(company_id) where status = 'active';
create table cost_version_lines (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id),
  version_id uuid not null, item_id uuid not null, material_paise bigint not null check (material_paise >= 0), labour_paise bigint not null default 0 check (labour_paise >= 0),
  overhead_paise bigint not null default 0 check (overhead_paise >= 0), total_paise bigint generated always as (material_paise + labour_paise + overhead_paise) stored,
  previous_paise bigint not null, source text not null check (source in ('rolled_up','standard','average','manual')),
  unique (version_id, item_id), foreign key (version_id, company_id) references cost_versions(id, company_id) on delete cascade, foreign key (item_id, company_id) references items(id, company_id));
create function cost_lines_frozen() returns trigger language plpgsql as $$ begin
  if (select status from cost_versions where id = coalesce(new.version_id, old.version_id)) <> 'draft' then raise exception 'Only a draft cost version can be changed' using errcode = 'P0001'; end if;
  return coalesce(new, old); end $$;
create trigger cost_lines_frozen before insert or update or delete on cost_version_lines for each row execute function cost_lines_frozen();

-- A job keeps the standard it was released with, so activating new costs never rewrites the variance of earlier jobs.
alter table work_orders add column std_unit_paise bigint, add column cost_version_id uuid;
update work_orders w set std_unit_paise = i.std_cost_paise from items i where i.id = w.item_id and w.status <> 'planned';

do $$ declare t text; begin
  foreach t in array array['cost_versions','cost_version_lines'] loop
    execute format('alter table %I enable row level security', t); execute format('alter table %I force row level security', t);
    execute format($p$create policy tenant_isolation on %I using (company_id = nullif(current_setting('app.company_id', true), '')::uuid) with check (company_id = nullif(current_setting('app.company_id', true), '')::uuid)$p$, t);
  end loop; end $$;
grant select, insert, update, delete on cost_versions, cost_version_lines to mfg_app;
