-- Unfinished form entries, kept per person and company until the form is saved. Never holds passwords or files (see lib/domain/drafts.ts).
create table form_drafts (company_id uuid not null references companies(id), user_id uuid not null references users(id), form_key text not null check (char_length(form_key) between 1 and 60),
  data jsonb not null check (jsonb_typeof(data) = 'object'), updated_at timestamptz not null default now(), primary key (company_id, user_id, form_key));
alter table form_drafts enable row level security; alter table form_drafts force row level security;
create policy tenant_isolation on form_drafts using (company_id = nullif(current_setting('app.company_id', true), '')::uuid) with check (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
create policy own_rows on form_drafts as restrictive using (user_id::text = current_setting('app.user_id', true)) with check (user_id::text = current_setting('app.user_id', true));
grant select, insert, update, delete on form_drafts to mfg_app;
