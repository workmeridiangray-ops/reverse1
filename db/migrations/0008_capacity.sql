-- Machine allocation and dated capacity exceptions (holidays, overtime, planned stoppages).
alter table machines add column active boolean not null default true;
alter table wo_operations add column machine_id uuid,
  add constraint wo_operations_machine_fk foreign key (machine_id, company_id) references machines(id, company_id);
create index wo_ops_machine on wo_operations(machine_id) where machine_id is not null;
create table capacity_exceptions (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id),
  plant_id uuid not null, work_centre_id uuid, machine_id uuid, day date not null,
  hours numeric(6,2) not null check (hours between 0 and 24), reason text not null, created_by uuid, created_at timestamptz not null default now(),
  check (machine_id is null or work_centre_id is not null),
  unique nulls not distinct (company_id, plant_id, work_centre_id, machine_id, day),
  foreign key (plant_id, company_id) references plants(id, company_id),
  foreign key (work_centre_id, company_id) references work_centres(id, company_id),
  foreign key (machine_id, company_id) references machines(id, company_id));
alter table schedule_history add column old_machine_id uuid, add column new_machine_id uuid;

-- An operation can only run on a machine of its own work centre, whichever code path writes it.
create function op_machine_matches() returns trigger language plpgsql as $$ begin
  if new.machine_id is not null and not exists (select 1 from machines m where m.id = new.machine_id and m.work_centre_id = new.work_centre_id) then
    raise exception 'That machine does not belong to the operation''s work centre' using errcode = 'P0001'; end if;
  return new; end $$;
create trigger op_machine_check before insert or update of machine_id, work_centre_id on wo_operations for each row execute function op_machine_matches();

alter table capacity_exceptions enable row level security; alter table capacity_exceptions force row level security;
create policy tenant_isolation on capacity_exceptions using (company_id = nullif(current_setting('app.company_id', true), '')::uuid) with check (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
create policy plant_scope on capacity_exceptions as restrictive using (app_plants() is null or plant_id = any(app_plants()));
grant select, insert, update, delete on capacity_exceptions to mfg_app;
