-- Saved list filters. The table existed but was unused; a view belongs to one person inside one company.
alter table saved_views add column created_at timestamptz not null default now();
alter table saved_views add constraint saved_views_name_len check (char_length(name) between 1 and 40);
create unique index saved_views_name on saved_views(company_id, user_id, page, lower(name));
create policy own_rows on saved_views as restrictive using (user_id::text = current_setting('app.user_id', true)) with check (user_id::text = current_setting('app.user_id', true));
