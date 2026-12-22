-- Bin hierarchy and putaway. A receiving area is an ordinary stock location flagged is_receiving: goods there already count as
-- stock (so planning does not buy them again) but stay on the putaway list until moved to a bin.
alter table locations add column parent_id uuid, add column is_receiving boolean not null default false, add column active boolean not null default true,
  add constraint locations_parent_fk foreign key (parent_id, company_id) references locations(id, company_id),
  add constraint receiving_is_stock check (not is_receiving or kind = 'stock');
create table putaway_rules (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id),
  item_id uuid not null, location_id uuid not null, priority int not null default 10 check (priority > 0), max_qty numeric(18,4) check (max_qty > 0),
  created_at timestamptz not null default now(), unique (item_id, location_id),
  foreign key (item_id, company_id) references items(id, company_id), foreign key (location_id, company_id) references locations(id, company_id));

create function location_parent_ok() returns trigger language plpgsql as $$
declare p record; begin
  if new.parent_id is null then return new; end if;
  select plant_id, is_receiving into p from locations where id = new.parent_id;
  if p.plant_id is distinct from new.plant_id then raise exception 'A bin must be in the same plant as the location it sits in' using errcode = 'P0001'; end if;
  if exists (with recursive up(id, parent_id) as (select id, parent_id from locations where id = new.parent_id
      union select l.id, l.parent_id from locations l join up on l.id = up.parent_id) select 1 from up where id = new.id) then
    raise exception 'A location cannot sit inside itself' using errcode = 'P0001'; end if;
  return new; end $$;
create trigger location_parent before insert or update of parent_id, plant_id on locations for each row execute function location_parent_ok();

alter table putaway_rules enable row level security; alter table putaway_rules force row level security;
create policy tenant_isolation on putaway_rules using (company_id = nullif(current_setting('app.company_id', true), '')::uuid) with check (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
create policy plant_scope on putaway_rules as restrictive using (app_plants() is null or exists (select 1 from locations l where l.id = location_id));
grant select, insert, update, delete on putaway_rules to mfg_app;
