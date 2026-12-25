-- Fixes from review of the four additions.
-- 1. Urgent-phrase check: word boundaries (Postgres spells them \y), "breath" misspellings,
--    and "fitting" replaced by "having a fit" so "fitting in an appointment" is calm.
--    Mirrors URGENT_PATTERNS in lib/rules/messaging.ts (a parity test compares them).
-- 2. start_message_thread: lock the patient row so parallel requests cannot all pass the daily limit.
-- 3. A rate limiter for the PUBLIC invitation page/action (service role only, no personal data).

create or replace function app.looks_urgent(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    translate(p_text, chr(8216) || chr(8217) || chr(700), chr(39) || chr(39) || chr(39)) ~* any (array[
      '\ychest (pain|tightness)',
      '\y(can''?t|cannot|can not|unable to) breath',
      '\y(difficulty|trouble|struggling) (to )?breath',
      '\yshort(ness)? of breath',
      '\y(severe|heavy|uncontrolled) bleeding|\ybleeding (heavily|badly|a lot)|\ywon''?t stop bleeding',
      '\ysuicid|\ykill (myself|me)\y|\yend (my life|it all)\y|\yself[- ]?harm|\yoverdos',
      '\yunconscious|\yunresponsive|\ypassed out\y|\ycollapsed\y|\yseizure|\yhaving (a )?fit\y',
      '\ystroke\y|\yface (is )?drooping|\yslurred speech',
      '\yanaphyla|\ythroat (is )?(closing|swelling)|\y(tongue|lips|face) (is |are )?swell',
      '\yheart attack\y'
    ]), false)
$$;

create or replace function public.start_message_thread(p_category text, p_subject text, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid := app.patient_id(); clinic uuid := app.clinic_id(); tid uuid;
begin
  if pid is null or clinic is null then raise exception 'Only patients can start a conversation' using errcode = '42501'; end if;
  if p_category not in ('admin', 'medical') then raise exception 'Choose who your message is for' using errcode = '22023'; end if;
  -- Serialise this patient's new conversations so the count below cannot be raced.
  -- (no key update does not block other writers that only reference the patient row.)
  perform 1 from public.patients where id = pid and clinic_id = clinic for no key update;
  if (select count(*) from public.message_threads t where t.patient_id = pid and t.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'You have started several conversations today. Please add to an existing one, or try again tomorrow.' using errcode = '23514';
  end if;
  insert into public.message_threads (clinic_id, patient_id, category, subject, urgent)
  values (clinic, pid, p_category, p_subject, app.looks_urgent(p_subject || ' ' || p_body)) returning id into tid;
  insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values (clinic, tid, auth.uid(), 'patient', p_body);
  return tid;
end $$;

-- Rate limiter for the public invitation endpoints. Buckets are hashes chosen by the caller
-- (the server hashes the client address); nothing personal is stored. Only the service role may call it.
create table public.invite_attempts (
  id bigint generated always as identity primary key,
  bucket text not null check (length(bucket) between 8 and 128),
  at timestamptz not null default now()
);
create index invite_attempts_bucket_at on public.invite_attempts (bucket, at);
create index invite_attempts_at on public.invite_attempts (at);
alter table public.invite_attempts enable row level security;
revoke all on public.invite_attempts from anon, authenticated;
revoke all on sequence public.invite_attempts_id_seq from anon, authenticated;

-- Returns true and records the attempt if the bucket is under the limit; false (recording nothing) if not.
create or replace function public.allow_invite_attempt(p_bucket text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_limit < 1 or p_window_seconds < 1 then raise exception 'limit and window must be positive' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_bucket, 0));
  delete from public.invite_attempts where at < now() - interval '1 day';
  select count(*) into n from public.invite_attempts where bucket = p_bucket and at > now() - make_interval(secs => p_window_seconds);
  if n >= p_limit then return false; end if;
  insert into public.invite_attempts (bucket) values (p_bucket);
  return true;
end $$;
revoke all on function public.allow_invite_attempt(text, int, int) from public, anon, authenticated;
grant execute on function public.allow_invite_attempt(text, int, int) to service_role;

revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated;
