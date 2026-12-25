-- Everyday expense accounts, so overheads are never booked to cost of goods sold.
create or replace function app.seed_expense_accounts() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.accounts (tenant_id, code, name, type) values (new.tenant_id,'5200','General expenses','expense'), (new.tenant_id,'5210','Rent','expense'), (new.tenant_id,'5220','Travel','expense'), (new.tenant_id,'5230','Utilities','expense') on conflict do nothing;
  return new;
end $$;
-- fires once per company, when its standard chart (which includes cost of goods sold) is created
create trigger z_expense_accounts after insert on public.accounts for each row when (new.system_key = 'cogs') execute function app.seed_expense_accounts();
insert into public.accounts (tenant_id, code, name, type)
  select t.id, v.code, v.name, 'expense' from public.tenants t cross join (values ('5200','General expenses'), ('5210','Rent'), ('5220','Travel'), ('5230','Utilities')) v(code, name) on conflict do nothing;

-- Cost of goods sold and stock loss are posted by stock movements only.
create or replace function app.guard_expense_account() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.accounts where id = new.account_id and system_key in ('cogs','stock_loss')) then raise exception 'that account is posted by stock movements; choose another expense account'; end if;
  return new;
end $$;
create trigger a_guard_account before insert on public.expenses for each row execute function app.guard_expense_account();


-- ---------------------------------------------------------------- grants (repeated in every migration that adds functions)
revoke all on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.apply_provider_event(text,text,uuid,text,text,text), public.api_resolve_key(text),
  public.claim_webhook_deliveries(int), public.record_webhook_result(uuid,boolean,int,text), public.purge_webhook_deliveries() from authenticated;
grant execute on function public.apply_provider_event(text,text,uuid,text,text,text), public.api_resolve_key(text),
  public.claim_webhook_deliveries(int), public.record_webhook_result(uuid,boolean,int,text), public.purge_webhook_deliveries() to service_role;
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.tenant_id(), app.role(), app.has_role(public.app_role[]), app.is_platform_admin() to authenticated;
grant execute on function public.invitation_info(text) to anon;
grant execute on function public.submit_lead(text,text,text,text,text) to anon;
revoke execute on function public.claim_notification_emails(int), public.record_email_result(uuid,boolean) from authenticated;
grant execute on function public.claim_notification_emails(int), public.record_email_result(uuid,boolean) to service_role;
