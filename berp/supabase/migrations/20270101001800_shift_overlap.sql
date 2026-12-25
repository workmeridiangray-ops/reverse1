-- One person cannot be on two shifts at once, including shifts that run past midnight.
create or replace function public.add_shift(p_employee uuid, p_day date, p_starts time, p_ends time, p_note text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid := app.tenant_id(); new_id uuid; s timestamp := p_day + p_starts; e timestamp := p_day + p_ends + case when p_ends < p_starts then interval '1 day' else interval '0' end;
begin
  perform app.require_role('owner','manager');
  -- locking the person makes two simultaneous additions wait for each other
  perform 1 from public.employees where id = p_employee and tenant_id = t and (left_on is null or left_on >= p_day) for update;
  if not found then raise exception 'choose a current employee'; end if;
  if exists (select 1 from public.leave_requests where employee_id = p_employee and status = 'approved' and p_day between from_date and to_date) then raise exception 'this person has approved leave on that day'; end if;
  if exists (select 1 from public.shifts x where x.employee_id = p_employee and x.day between p_day - 1 and p_day + 1
             and (x.day + x.starts, x.day + x.ends + case when x.ends < x.starts then interval '1 day' else interval '0' end) overlaps (s, e)) then
    raise exception 'this person already has a shift that overlaps'; end if;
  insert into public.shifts (tenant_id, employee_id, day, starts, ends, note) values (t, p_employee, p_day, p_starts, p_ends, coalesce(p_note,'')) returning shifts.id into new_id; return new_id;
end $$;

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
