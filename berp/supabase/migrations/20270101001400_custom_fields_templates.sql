-- Custom fields (typed, validated in the database) and versioned document templates (plain text with whitelisted placeholders).
-- Neither can run code or change accounting meaning: fields are data, templates are escaped text.

-- ---------------------------------------------------------------- tenant legal details for documents
alter table public.tenants add column legal_name text, add column address text, add column gstin text, add column phone text, add column contact_email text, add column bank_details text;
alter table public.tenants add constraint tenants_legal_len check (length(coalesce(legal_name,'')) <= 150 and length(coalesce(address,'')) <= 400 and length(coalesce(bank_details,'')) <= 400 and length(coalesce(gstin,'')) <= 15);
grant update (legal_name, address, gstin, phone, contact_email, bank_details) on public.tenants to authenticated;

-- ---------------------------------------------------------------- custom fields
create table public.custom_field_defs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  entity text not null check (entity in ('customer','supplier','item','sales_order')),
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,29}$'),
  label text not null check (length(trim(label)) between 1 and 60),
  type text not null check (type in ('text','number','date','select','checkbox')),
  options text[], required boolean not null default false, active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, entity, key),
  check ((type = 'select') = (options is not null and cardinality(options) between 1 and 20))
);
alter table public.custom_field_defs enable row level security;
create policy cfd_read on public.custom_field_defs for select to authenticated using (tenant_id = (select app.tenant_id()));
grant select on public.custom_field_defs to authenticated;
create trigger audit after insert or update on public.custom_field_defs for each row execute function app.audit();

alter table public.customers add column custom jsonb not null default '{}' check (jsonb_typeof(custom) = 'object' and pg_column_size(custom) < 4000);
alter table public.suppliers add column custom jsonb not null default '{}' check (jsonb_typeof(custom) = 'object' and pg_column_size(custom) < 4000);
alter table public.items add column custom jsonb not null default '{}' check (jsonb_typeof(custom) = 'object' and pg_column_size(custom) < 4000);
alter table public.sales_orders add column custom jsonb not null default '{}' check (jsonb_typeof(custom) = 'object' and pg_column_size(custom) < 4000);

create or replace function app.validate_custom() returns trigger language plpgsql security definer set search_path = '' as $$
declare ent text := case tg_table_name when 'customers' then 'customer' when 'suppliers' then 'supplier' when 'items' then 'item' else 'sales_order' end;
        k text; v jsonb; d public.custom_field_defs; old_v jsonb;
begin
  for k, v in select * from jsonb_each(new.custom) loop
    old_v := case when tg_op = 'UPDATE' then old.custom -> k end;
    if old_v is not null and old_v = v then continue; end if;      -- untouched values are never re-validated (deactivated fields keep their history)
    select * into d from public.custom_field_defs where tenant_id = new.tenant_id and entity = ent and key = k;
    if d.id is null or not d.active then raise exception 'unknown or inactive custom field "%"', k using errcode = '23514'; end if;
    if v = 'null'::jsonb or (jsonb_typeof(v) = 'string' and v #>> '{}' = '') then
      if tg_op = 'INSERT' and d.required then raise exception '% is required', d.label using errcode = '23514'; end if;
      continue;
    end if;
    case d.type
      when 'text' then if jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 200 then raise exception '% must be text up to 200 characters', d.label using errcode = '23514'; end if;
      when 'number' then if jsonb_typeof(v) <> 'number' then raise exception '% must be a number', d.label using errcode = '23514'; end if;
      when 'checkbox' then if jsonb_typeof(v) <> 'boolean' then raise exception '% must be yes or no', d.label using errcode = '23514'; end if;
      when 'date' then
        if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '% must be a date (YYYY-MM-DD)', d.label using errcode = '23514'; end if;
        begin perform (v #>> '{}')::date; exception when others then raise exception '% is not a real date', d.label using errcode = '23514'; end;
      when 'select' then if jsonb_typeof(v) <> 'string' or not ((v #>> '{}') = any (d.options)) then raise exception '% must be one of: %', d.label, array_to_string(d.options, ', ') using errcode = '23514'; end if;
    end case;
  end loop;
  if tg_op = 'INSERT' and tg_table_name <> 'sales_orders' then
    for d in select * from public.custom_field_defs where tenant_id = new.tenant_id and entity = ent and active and required loop
      if not (new.custom ? d.key) or new.custom -> d.key = 'null'::jsonb or (new.custom ->> d.key) = '' then raise exception '% is required', d.label using errcode = '23514'; end if;
    end loop;
  end if;
  -- orders: required fields must be filled before the order is confirmed (they are created empty, then edited as a draft)
  if tg_table_name = 'sales_orders' then
    if tg_op = 'UPDATE' then
      if new.status = 'confirmed' and old.status = 'draft' then
        for d in select * from public.custom_field_defs where tenant_id = new.tenant_id and entity = 'sales_order' and active and required loop
          if not (new.custom ? d.key) or new.custom -> d.key = 'null'::jsonb or (new.custom ->> d.key) = '' then raise exception '% is required before an order can be confirmed', d.label using errcode = '23514'; end if;
        end loop;
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger validate_custom before insert or update of custom on public.customers for each row execute function app.validate_custom();
create trigger validate_custom before insert or update of custom on public.suppliers for each row execute function app.validate_custom();
create trigger validate_custom before insert or update of custom on public.items for each row execute function app.validate_custom();
create trigger validate_custom before insert or update of custom, status on public.sales_orders for each row execute function app.validate_custom();

create or replace function public.save_custom_field(p_entity text, p_key text, p_label text, p_type text, p_options text[], p_required boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); new_id uuid;
begin
  perform app.require_role('owner');
  if (select count(*) from public.custom_field_defs where tenant_id = t and entity = p_entity and active) >= 10 then raise exception 'at most 10 active custom fields per record type'; end if;
  insert into public.custom_field_defs (tenant_id, entity, key, label, type, options, required)
  values (t, p_entity, lower(trim(p_key)), trim(p_label), p_type, case when p_type = 'select' then p_options end, coalesce(p_required, false)) returning custom_field_defs.id into new_id;
  return new_id;
end $$;

create or replace function public.set_custom_field_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner');
  if p_active and (select count(*) from public.custom_field_defs d2 where d2.tenant_id = app.tenant_id() and d2.active and d2.entity = (select entity from public.custom_field_defs where id = p_id)) >= 10 then raise exception 'at most 10 active custom fields per record type'; end if;
  update public.custom_field_defs set active = p_active where id = p_id and tenant_id = app.tenant_id();
  if not found then raise exception 'field not found'; end if;
end $$;

create or replace function public.set_order_custom(p_order uuid, p_custom jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('owner','manager','sales');
  update public.sales_orders set custom = coalesce(p_custom, '{}') where id = p_order and tenant_id = app.tenant_id() and status = 'draft';
  if not found then raise exception 'only a draft order can be edited'; end if;
end $$;

-- ---------------------------------------------------------------- document templates (versioned, effective-dated)
create table public.document_template_versions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  doc_type text not null check (doc_type in ('invoice','sales_order','delivery_note','purchase_order')),
  version int not null, effective_from date not null,
  header_text text not null default '' check (length(header_text) <= 600), footer_text text not null default '' check (length(footer_text) <= 1000),
  show_gstin boolean not null default true, show_bank boolean not null default true, show_tax_breakup boolean not null default true,
  created_by uuid, created_at timestamptz not null default now(),
  unique (tenant_id, doc_type, version)
);
alter table public.document_template_versions enable row level security;
create policy dtv_read on public.document_template_versions for select to authenticated using (tenant_id = (select app.tenant_id()));
grant select on public.document_template_versions to authenticated;
create trigger immutable before update or delete on public.document_template_versions for each row execute function app.immutable();
create trigger audit after insert on public.document_template_versions for each row execute function app.audit();

create or replace function app.template_placeholders() returns text[] language sql immutable as $$
  select array['company.name','company.address','company.gstin','company.phone','company.email','company.bank','doc.number','doc.date','doc.total','party.name','party.gstin'] $$;

create or replace function public.save_document_template(p_type text, p_from date, p_header text, p_footer text, p_gstin boolean, p_bank boolean, p_tax boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); v int; tok text;
begin
  perform app.require_role('owner');
  if coalesce(p_header,'') ~ '[<>]' or coalesce(p_footer,'') ~ '[<>]' then raise exception 'templates are plain text: remove < and >' using errcode = '23514'; end if;
  for tok in select (regexp_matches(coalesce(p_header,'') || ' ' || coalesce(p_footer,''), '\{\{\s*([^}]*?)\s*\}\}', 'g'))[1] loop
    if not (tok = any (app.template_placeholders())) then raise exception 'unknown placeholder {{%}}; allowed: %', tok, array_to_string(app.template_placeholders(), ', ') using errcode = '23514'; end if;
  end loop;
  if coalesce(p_header,'') ~ '\{\{[^}]*$' or coalesce(p_footer,'') ~ '\{\{[^}]*$' then raise exception 'unclosed {{ in template' using errcode = '23514'; end if;
  select coalesce(max(version), 0) + 1 into v from public.document_template_versions where tenant_id = t and doc_type = p_type;
  insert into public.document_template_versions (tenant_id, doc_type, version, effective_from, header_text, footer_text, show_gstin, show_bank, show_tax_breakup, created_by)
  values (t, p_type, v, p_from, coalesce(p_header,''), coalesce(p_footer,''), p_gstin, p_bank, p_tax, auth.uid());
  return v;
end $$;

-- the version in force on a document date (latest version whose effective date has arrived)
create or replace function public.template_for(p_type text, p_date date) returns public.document_template_versions
language sql stable security invoker set search_path = '' as $$
  select * from public.document_template_versions where doc_type = p_type and effective_from <= p_date order by version desc limit 1
$$;

revoke all on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.apply_provider_event(text,text,uuid,text,text,text), public.api_resolve_key(text),
  public.claim_webhook_deliveries(int), public.record_webhook_result(uuid,boolean,int,text), public.purge_webhook_deliveries() from authenticated;
grant execute on function public.apply_provider_event(text,text,uuid,text,text,text), public.api_resolve_key(text),
  public.claim_webhook_deliveries(int), public.record_webhook_result(uuid,boolean,int,text), public.purge_webhook_deliveries() to service_role;
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.tenant_id(), app.role(), app.has_role(public.app_role[]), app.is_platform_admin() to authenticated;
