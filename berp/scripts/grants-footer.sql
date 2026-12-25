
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
