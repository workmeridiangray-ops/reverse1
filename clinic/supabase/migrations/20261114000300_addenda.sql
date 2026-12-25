-- Addenda: corrections and additions to SIGNED consultation notes.
-- A signed note is never edited (app.consultation_rules). An addendum is a new
-- immutable entry; the database sets author, patient and time, so none can be forged.
-- mirrors lib/rules/addenda.ts

create table public.consultation_addenda (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  consultation_id uuid not null,
  patient_id uuid not null,
  author_id uuid not null,
  kind text not null check (kind in ('correction', 'additional')),
  section text check (section in ('subjective', 'objective', 'assessment', 'plan')),
  body text not null check (length(trim(body)) between 5 and 4000),
  created_at timestamptz not null default now(),
  unique (id, clinic_id),
  foreign key (consultation_id, clinic_id) references public.consultations (id, clinic_id),
  foreign key (patient_id, clinic_id) references public.patients (id, clinic_id),
  foreign key (author_id, clinic_id) references public.profiles (id, clinic_id),
  check (kind <> 'correction' or section is not null)
);
create index consultation_addenda_consult_idx on public.consultation_addenda (consultation_id, created_at);

create or replace function app.addendum_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select x.patient_id, x.signed_at, x.doctor_id into c from public.consultations x
   where x.id = new.consultation_id and x.clinic_id = new.clinic_id;
  if c.signed_at is null then
    raise exception 'Only a signed note can have an addendum. Edit the note instead.' using errcode = '23514';
  end if;
  if auth.uid() is not null then
    if auth.uid() <> c.doctor_id then
      raise exception 'Only the doctor who wrote the note can add to it' using errcode = '42501';
    end if;
    new.author_id := auth.uid();
    new.created_at := now();
  end if;
  new.patient_id := c.patient_id;
  return new;
end $$;
create trigger addendum_rules before insert on public.consultation_addenda
  for each row execute function app.addendum_rules();
create trigger immutable_record before update or delete on public.consultation_addenda
  for each row execute function app.immutable_record();
create trigger audit_row after insert on public.consultation_addenda
  for each row execute function app.audit_row();

alter table public.consultation_addenda enable row level security;
revoke all on public.consultation_addenda from anon, authenticated;
grant select, insert on public.consultation_addenda to authenticated;
create policy addenda_select on public.consultation_addenda for select to authenticated
  using (clinic_id = (select app.clinic_id()) and (select app.has_role('doctor')));
create policy addenda_insert on public.consultation_addenda for insert to authenticated
  with check (clinic_id = (select app.clinic_id()) and (select app.has_role('doctor')));

revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated;
