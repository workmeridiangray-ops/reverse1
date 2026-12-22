-- Support view: a platform-support session can be bound to one approved, time-limited request. It never becomes a membership.
alter table support_access drop constraint support_access_status_check;
alter table support_access add constraint support_access_status_check check (status in ('requested','approved','denied','expired','ended'));
alter table support_access add column entered_at timestamptz, add column ended_at timestamptz, add column ended_by uuid references users(id);
create index support_access_requester on support_access(requested_by, created_at desc);
alter table sessions add column support_access_id uuid references support_access(id);
