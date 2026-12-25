-- Patient messaging to the care team, in two lanes.
--   admin    -> reception and administrators      (appointments, bills, paperwork)
--   medical  -> doctors only                      (administrators never read these)
-- Emergencies are WARNED about, never blocked. The urgent flag is set by THE DATABASE from the
-- text (app.looks_urgent, mirrors lib/rules/messaging.ts) so a client cannot hide it.
-- Rate limits and the reply clock live here too.
-- PLACEHOLDER: urgent phrases and the 48 h reply target need clinician / clinic review.

create table public.message_threads (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  patient_id uuid not null,
  category text not null check (category in ('admin', 'medical')),
  subject text not null check (length(trim(subject)) between 1 and 120),
  status text not null default 'open' check (status in ('open', 'closed')),
  urgent boolean not null default false,
  awaiting text not null default 'staff' check (awaiting in ('staff', 'patient')),
  waiting_since timestamptz default now(),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid,
  unique (id, clinic_id),
  foreign key (patient_id, clinic_id) references public.patients (id, clinic_id),
  foreign key (closed_by, clinic_id) references public.profiles (id, clinic_id),
  check ((status = 'closed') = (closed_at is not null)),
  check ((awaiting = 'staff') = (waiting_since is not null))
);
create index message_threads_patient_idx on public.message_threads (patient_id, last_message_at desc);
create index message_threads_queue_idx on public.message_threads (clinic_id, category, status, awaiting);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  thread_id uuid not null,
  sender_id uuid not null,
  sender_role public.app_role not null,
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  unique (id, clinic_id),
  foreign key (thread_id, clinic_id) references public.message_threads (id, clinic_id),
  foreign key (sender_id, clinic_id) references public.profiles (id, clinic_id)
);
create index messages_thread_idx on public.messages (thread_id, created_at);

-- mirrors looksUrgent() in lib/rules/messaging.ts
create or replace function app.looks_urgent(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    translate(p_text, chr(8216) || chr(8217) || chr(700), chr(39) || chr(39) || chr(39)) ~* any (array[
      'chest (pain|tightness)',
      '(can''?t|cannot|can not|unable to) breathe',
      '(difficulty|trouble|struggling) (to )?breath',
      'short(ness)? of breath',
      '(severe|heavy|uncontrolled) bleeding|bleeding (heavily|badly|a lot)|won''?t stop bleeding',
      'suicid|kill (myself|me)|end (my life|it all)|self[- ]?harm|overdos',
      'unconscious|unresponsive|passed out|collapsed|seizure|fitting',
      'stroke|face (is )?drooping|slurred speech',
      'anaphyla|throat (is )?(closing|swelling)|(tongue|lips|face) (is |are )?swell',
      'heart attack'
    ]), false)
$$;

-- Who may handle a lane. mirrors canHandle()
create or replace function app.can_handle(p_category text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case p_category when 'medical' then coalesce(app.role() = 'doctor', false)
                         else coalesce(app.role() in ('receptionist', 'admin'), false) end
$$;

create or replace function app.message_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  t public.message_threads;
  uid uuid := auth.uid();
  r public.app_role := app.role();
begin
  select * into t from public.message_threads where id = new.thread_id and clinic_id = new.clinic_id for update;
  if uid is not null then
    if r = 'patient' then
      if t.patient_id is distinct from app.patient_id() then
        raise exception 'That conversation is not yours' using errcode = '42501';
      end if;
    elsif not app.can_handle(t.category) then
      raise exception 'Your role cannot answer this kind of message' using errcode = '42501';
    end if;
    if t.status <> 'open' then
      raise exception 'This conversation is closed' using errcode = '23514';
    end if;
    if (select count(*) from public.messages m where m.thread_id = new.thread_id and m.sender_id = uid
         and m.created_at > now() - interval '1 hour') >= 20 then
      raise exception 'Too many messages in a short time. Please wait a little before sending more.' using errcode = '23514';
    end if;
    new.sender_id := uid;
    new.sender_role := r;
    new.created_at := now();
  end if;
  return new;
end $$;
create trigger message_rules before insert on public.messages for each row execute function app.message_rules();

create or replace function app.message_after()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.message_threads t set
    last_message_at = new.created_at,
    urgent = t.urgent or (new.sender_role = 'patient' and app.looks_urgent(new.body)),
    awaiting = case when new.sender_role = 'patient' then 'staff' else 'patient' end,
    waiting_since = case when new.sender_role = 'patient' then (case when t.awaiting = 'staff' then coalesce(t.waiting_since, new.created_at) else new.created_at end) else null end
  where t.id = new.thread_id;
  return null;
end $$;
create trigger message_after after insert on public.messages for each row execute function app.message_after();
create trigger immutable_record before update or delete on public.messages for each row execute function app.immutable_record();
create trigger audit_row after insert on public.messages for each row execute function app.audit_row();
create trigger audit_row after insert or update on public.message_threads for each row execute function app.audit_row();

alter table public.message_threads enable row level security;
alter table public.messages enable row level security;
revoke all on public.message_threads, public.messages from anon, authenticated;
grant select on public.message_threads to authenticated;
grant select, insert on public.messages to authenticated;

create policy threads_select on public.message_threads for select to authenticated
  using (clinic_id = (select app.clinic_id())
         and (patient_id = (select app.patient_id()) or (select app.can_handle(category))));
create policy messages_select on public.messages for select to authenticated
  using (exists (select 1 from public.message_threads t where t.id = messages.thread_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (clinic_id = (select app.clinic_id()) and (select app.has_role('patient', 'doctor', 'receptionist', 'admin')));

-- Start a conversation: thread + first message atomically; the patient is the caller.
create or replace function public.start_message_thread(p_category text, p_subject text, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid := app.patient_id(); clinic uuid := app.clinic_id(); tid uuid;
begin
  if pid is null or clinic is null then raise exception 'Only patients can start a conversation' using errcode = '42501'; end if;
  if p_category not in ('admin', 'medical') then raise exception 'Choose who your message is for' using errcode = '22023'; end if;
  if (select count(*) from public.message_threads t where t.patient_id = pid and t.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'You have started several conversations today. Please add to an existing one, or try again tomorrow.' using errcode = '23514';
  end if;
  insert into public.message_threads (clinic_id, patient_id, category, subject, urgent)
  values (clinic, pid, p_category, p_subject, app.looks_urgent(p_subject || ' ' || p_body)) returning id into tid;
  insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values (clinic, tid, auth.uid(), 'patient', p_body);
  return tid;
end $$;

-- Close (patient or lane staff) or reopen (lane staff only).
create or replace function public.set_message_thread_status(p_thread uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.message_threads; r public.app_role := app.role();
begin
  select * into t from public.message_threads where id = p_thread and clinic_id = app.clinic_id() for update;
  if not found then raise exception 'Conversation not found' using errcode = 'P0002'; end if;
  if p_status not in ('open', 'closed') then raise exception 'Invalid status' using errcode = '22023'; end if;
  if r = 'patient' then
    if t.patient_id is distinct from app.patient_id() or p_status <> 'closed' then
      raise exception 'You can close your own conversations' using errcode = '42501';
    end if;
  elsif not app.can_handle(t.category) then
    raise exception 'Your role cannot manage this kind of message' using errcode = '42501';
  end if;
  update public.message_threads set status = p_status,
    closed_at = case when p_status = 'closed' then now() end, closed_by = case when p_status = 'closed' then auth.uid() end
  where id = p_thread;
end $$;
revoke all on function public.start_message_thread(text, text, text), public.set_message_thread_status(uuid, text) from public, anon;
grant execute on function public.start_message_thread(text, text, text), public.set_message_thread_status(uuid, text) to authenticated;

-- Record views of a conversation too.
create or replace function public.log_record_access(p_table text, p_record_id uuid, p_reason text default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare patient uuid;
begin
  case p_table
    when 'patients' then select p.id into patient from public.patients p where p.id = p_record_id;
    when 'appointments' then select a.patient_id into patient from public.appointments a where a.id = p_record_id;
    when 'consultations' then select c.patient_id into patient from public.consultations c where c.id = p_record_id;
    when 'prescriptions' then select x.patient_id into patient from public.prescriptions x where x.id = p_record_id;
    when 'invoices' then select i.patient_id into patient from public.invoices i where i.id = p_record_id;
    when 'lab_orders' then select o.patient_id into patient from public.lab_orders o where o.id = p_record_id;
    when 'message_threads' then select t.patient_id into patient from public.message_threads t where t.id = p_record_id;
    else raise exception 'Unsupported table %', p_table using errcode = '22023';
  end case;
  if patient is null then
    raise exception 'Record not found' using errcode = 'P0002';
  end if;
  perform app.write_view_log(p_table, p_record_id, patient, p_reason);
end $$;

revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated;
