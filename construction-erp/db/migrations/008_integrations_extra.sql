alter table webhook_deliveries add column last_attempt_at timestamptz;
alter table projects add column import_note text;
