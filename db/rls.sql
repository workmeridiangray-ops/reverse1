do $$ declare t record; begin
  for t in select c.table_name from information_schema.columns c join information_schema.tables tb on tb.table_schema=c.table_schema and tb.table_name=c.table_name
    where c.table_schema='public' and c.column_name='tenant_id' and tb.table_type='BASE TABLE'
      and c.table_name not in ('memberships','subscriptions','platform_invoices','platform_payments','support_access','platform_audit','jobs','email_outbox','platform_incidents','platform_credits','api_keys','deletion_jobs')
  loop
    execute format('alter table %I enable row level security', t.table_name);
    execute format('alter table %I force row level security', t.table_name);
    execute format('drop policy if exists tenant_isolation on %I', t.table_name);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_tenant()) with check (tenant_id = app_tenant())', t.table_name);
  end loop; end $$;
alter table memberships enable row level security; alter table memberships force row level security;
drop policy if exists m_read on memberships; drop policy if exists m_write on memberships;
create policy m_read on memberships for select using (tenant_id = app_tenant() or user_id = app_user() or app_system());
create policy m_write on memberships for all using (tenant_id = app_tenant() or app_system()) with check (tenant_id = app_tenant() or app_system());
alter table tenants enable row level security; alter table tenants force row level security;
drop policy if exists t_read on tenants; drop policy if exists t_write on tenants;
create policy t_read on tenants for select using (id = app_tenant() or app_platform() or app_system() or exists (select 1 from memberships m where m.tenant_id = tenants.id and m.user_id = app_user()));
create policy t_write on tenants for all using (id = app_tenant() or app_platform() or app_system()) with check (id = app_tenant() or app_platform() or app_system());
do $$ declare t text; begin
  foreach t in array array['subscriptions','platform_invoices','platform_payments','support_access','platform_credits','api_keys'] loop
    execute format('alter table %I enable row level security', t); execute format('alter table %I force row level security', t);
    execute format('drop policy if exists tenant_isolation on %I', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_tenant() or app_platform() or app_system()) with check (tenant_id = app_tenant() or app_platform() or app_system())', t);
  end loop; end $$;
alter table users enable row level security; alter table users force row level security;
drop policy if exists u_read on users; drop policy if exists u_write on users;
create policy u_read on users for select using (id = app_user() or app_platform() or app_system() or exists (select 1 from memberships m where m.user_id = users.id and m.tenant_id = app_tenant()));
create policy u_write on users for all using (id = app_user() or app_system() or app_platform()) with check (id = app_user() or app_system() or app_platform());
do $$ declare t text; begin
  foreach t in array array['sessions','user_tokens','jobs','email_outbox','idempotency_keys','rate_limits','webhook_events','leads','platform_audit','platform_incidents','deletion_jobs'] loop
    execute format('alter table %I enable row level security', t); execute format('alter table %I force row level security', t);
    execute format('drop policy if exists sys_only on %I', t);
    execute format('create policy sys_only on %I using (app_system() or app_platform()) with check (app_system() or app_platform())', t);
  end loop; end $$;
do $$ declare t text; begin
  foreach t in array array['plans','plan_versions','coupons','announcements'] loop
    execute format('alter table %I enable row level security', t); execute format('alter table %I force row level security', t);
    execute format('drop policy if exists cat_read on %I', t); execute format('drop policy if exists cat_write on %I', t);
    execute format('create policy cat_read on %I for select using (true)', t);
    execute format('create policy cat_write on %I for all using (app_platform() or app_system()) with check (app_platform() or app_system())', t);
  end loop; end $$;
drop policy if exists fee_sys_read on fee_payments; create policy fee_sys_read on fee_payments for select using (app_system());
drop policy if exists cfg_sys_read on tenant_payment_config; create policy cfg_sys_read on tenant_payment_config for select using (app_system());
-- Accepting an invitation starts from an unguessable token, before any tenant context exists. Read-only, system mode only.
drop policy if exists inv_sys_read on invitations; create policy inv_sys_read on invitations for select using (app_system());
-- A user can read the role names of workspaces they belong to (workspace chooser), nothing else.
drop policy if exists roles_member_read on roles;
create policy roles_member_read on roles for select using (exists (select 1 from memberships m where m.role_id = roles.id and m.tenant_id = roles.tenant_id and m.user_id = app_user()));
-- Tenant code may enqueue jobs / emails and record idempotency keys, but only for its own tenant. Reads and updates stay system-only.
drop policy if exists jobs_tenant_insert on jobs; create policy jobs_tenant_insert on jobs for insert with check (tenant_id = app_tenant());
drop policy if exists outbox_tenant_insert on email_outbox; create policy outbox_tenant_insert on email_outbox for insert with check (tenant_id = app_tenant());
drop policy if exists idem_tenant_insert on idempotency_keys; create policy idem_tenant_insert on idempotency_keys for insert with check (key like app_tenant()::text || ':%');
-- ON CONFLICT (dedupe_key) needs read visibility of the conflicting row; allow tenants to see only their own queued jobs (payloads carry ids, never secrets).
drop policy if exists jobs_tenant_read on jobs; create policy jobs_tenant_read on jobs for select using (tenant_id = app_tenant());
-- Campus limits. RESTRICTIVE policies narrow tenant_isolation: they do nothing until app.campus_ids is set (staff tied to campuses), then hide other campuses' people and everything recorded about them.
drop policy if exists campus_scope on students; create policy campus_scope on students as restrictive using (campus_ok(campus_id));
drop policy if exists campus_scope on programmes; create policy campus_scope on programmes as restrictive using (campus_ok(coalesce(campus_id, (select d.campus_id from departments d where d.id = department_id))));
drop policy if exists campus_scope on rooms; create policy campus_scope on rooms as restrictive using (campus_ok(campus_id));
drop policy if exists campus_scope on sections; create policy campus_scope on sections as restrictive using (app_campuses() is null or exists (select 1 from offerings o join courses c on c.id = o.course_id join departments d on d.id = c.department_id where o.id = offering_id and campus_ok(d.campus_id)));
do $$ declare t record; begin
  for t in select c.table_name from information_schema.columns c join information_schema.tables tb on tb.table_schema=c.table_schema and tb.table_name=c.table_name
    where c.table_schema='public' and c.column_name='student_id' and tb.table_type='BASE TABLE' and c.table_name not in ('memberships','invitations','applications') loop
    execute format('drop policy if exists campus_scope on %I', t.table_name);
    execute format('create policy campus_scope on %I as restrictive using (app_campuses() is null or student_id is null or exists (select 1 from students s where s.id = student_id))', t.table_name);
  end loop;
  for t in select c.table_name from information_schema.columns c join information_schema.tables tb on tb.table_schema=c.table_schema and tb.table_name=c.table_name
    where c.table_schema='public' and c.column_name='section_id' and tb.table_type='BASE TABLE'
      and not exists (select 1 from information_schema.columns x where x.table_schema='public' and x.table_name=c.table_name and x.column_name='student_id') loop
    execute format('drop policy if exists campus_scope on %I', t.table_name);
    execute format('create policy campus_scope on %I as restrictive using (app_campuses() is null or section_id is null or exists (select 1 from sections s where s.id = section_id))', t.table_name);
  end loop;
  for t in select unnest(array['applications','seat_matrix','batches','fee_plans']) as table_name loop
    execute format('drop policy if exists campus_scope on %I', t.table_name);
    execute format('create policy campus_scope on %I as restrictive using (app_campuses() is null or exists (select 1 from programmes p where p.id = programme_id))', t.table_name);
  end loop; end $$;
