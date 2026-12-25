-- Invitations: an administrator invites by email + role; the invitee follows a single-use,
-- expiring link and sets a password. Only a SHA-256 hash of the link secret is stored.
-- mirrors lib/rules/invitations.ts

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  email text not null check (email = lower(email) and length(email) <= 254),
  full_name text not null check (length(trim(full_name)) between 1 and 200),
  role public.app_role not null,
  patient_id uuid,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  expires_at timestamptz not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  unique (id, clinic_id),
  foreign key (patient_id, clinic_id) references public.patients (id, clinic_id),
  foreign key (created_by, clinic_id) references public.profiles (id, clinic_id),
  check ((role = 'patient') = (patient_id is not null))
);
create index invitations_clinic_idx on public.invitations (clinic_id, created_at desc);

create or replace function app.invitation_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.email := lower(trim(new.email));
    new.status := 'pending';
    new.accepted_at := null;
    new.expires_at := now() + interval '7 days';
    new.created_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
    if new.patient_id is not null and exists (select 1 from public.patients p where p.id = new.patient_id and p.clinic_id = new.clinic_id and p.auth_user_id is not null) then
      raise exception 'That patient already has a portal account' using errcode = '23514';
    end if;
    return new;
  end if;
  -- UPDATE (from the app): an administrator can only revoke a pending invitation.
  if auth.uid() is not null then
    if old.status <> 'pending' or new.status <> 'revoked' then
      raise exception 'An invitation can only be revoked while it is pending' using errcode = '42501';
    end if;
    if (new.clinic_id, new.email, new.full_name, new.role, new.patient_id, new.token_hash, new.expires_at, new.created_by)
       is distinct from (old.clinic_id, old.email, old.full_name, old.role, old.patient_id, old.token_hash, old.expires_at, old.created_by) then
      raise exception 'An invitation cannot be edited' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger invitation_rules before insert or update on public.invitations
  for each row execute function app.invitation_rules();
create trigger audit_row after insert or update on public.invitations for each row execute function app.audit_row();

alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated;
grant select, insert, update on public.invitations to authenticated;
create policy invitations_select on public.invitations for select to authenticated
  using (clinic_id = (select app.clinic_id()) and (select app.has_role('admin')));
create policy invitations_insert on public.invitations for insert to authenticated
  with check (clinic_id = (select app.clinic_id()) and (select app.has_role('admin')));
create policy invitations_update on public.invitations for update to authenticated
  using (clinic_id = (select app.clinic_id()) and (select app.has_role('admin')))
  with check (clinic_id = (select app.clinic_id()));

-- Used only by the server's one service-role module. Callable by service_role and nobody else.
create or replace function public.lookup_invitation(p_hash text)
returns table (id uuid, email text, full_name text, role public.app_role, clinic_name text, state text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.email, i.full_name, i.role, c.name,
         case when i.status <> 'pending' then i.status when i.expires_at <= now() then 'expired' else 'pending' end
  from public.invitations i join public.clinics c on c.id = i.clinic_id
  where i.token_hash = p_hash
$$;

create or replace function public.accept_invitation(p_hash text, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare inv public.invitations;
begin
  select * into inv from public.invitations where token_hash = p_hash for update;
  if not found then raise exception 'This invitation link is not valid' using errcode = 'P0002'; end if;
  if inv.status <> 'pending' then raise exception 'This invitation has already been used or withdrawn' using errcode = '23514'; end if;
  if inv.expires_at <= now() then raise exception 'This invitation has expired' using errcode = '23514'; end if;
  insert into public.profiles (id, clinic_id, role, full_name) values (p_user, inv.clinic_id, inv.role, inv.full_name);
  if inv.role = 'patient' then
    update public.patients set auth_user_id = p_user where id = inv.patient_id and clinic_id = inv.clinic_id and auth_user_id is null;
    if not found then raise exception 'That patient record is not available' using errcode = '23514'; end if;
  end if;
  update public.invitations set status = 'accepted', accepted_at = now() where id = inv.id;
end $$;

revoke all on function public.lookup_invitation(text) from public, anon, authenticated;
revoke all on function public.accept_invitation(text, uuid) from public, anon, authenticated;
grant execute on function public.lookup_invitation(text) to service_role;
grant execute on function public.accept_invitation(text, uuid) to service_role;

revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated;
