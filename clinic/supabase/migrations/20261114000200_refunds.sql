-- Refunds: reversing entries with four-eyes approval.
--   * a payment is never edited; a refund is a new row that references it
--   * reception or an administrator requests; a DIFFERENT administrator decides
--   * a pending request RESERVES its amount (cannot over-refund the same payment)
--   * only APPROVED refunds change the invoice's figures
-- mirrors lib/rules/refunds.ts and lib/rules/invoice.ts (refundsMinor)

alter table public.payments add constraint payments_id_clinic_key unique (id, clinic_id);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  invoice_id uuid not null,
  payment_id uuid not null,
  patient_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  reason text not null check (length(trim(reason)) between 5 and 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 300),
  unique (id, clinic_id),
  foreign key (invoice_id, clinic_id) references public.invoices (id, clinic_id),
  foreign key (payment_id, clinic_id) references public.payments (id, clinic_id),
  foreign key (patient_id, clinic_id) references public.patients (id, clinic_id),
  foreign key (requested_by, clinic_id) references public.profiles (id, clinic_id),
  foreign key (decided_by, clinic_id) references public.profiles (id, clinic_id),
  check ((status in ('approved', 'declined')) = (decided_by is not null and decided_at is not null))
);
create index refunds_invoice_idx on public.refunds (invoice_id);
create index refunds_payment_idx on public.refunds (payment_id);
create index refunds_pending_idx on public.refunds (clinic_id) where status = 'pending';

-- What can still be refunded on a payment (pending and approved refunds reserve money).
create or replace function app.refundable_minor(p_payment uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select p.amount_minor - coalesce((select sum(r.amount_minor) from public.refunds r
                                    where r.payment_id = p.id and r.status in ('pending', 'approved')), 0)
  from public.payments p where p.id = p_payment
$$;

-- Approved refunds on an invoice. SECURITY DEFINER so a patient's balance is right even though
-- patients cannot read the refunds table.
create or replace function app.approved_refunds_minor(p_invoice uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(r.amount_minor), 0)::bigint from public.refunds r where r.invoice_id = p_invoice and r.status = 'approved'
$$;

create or replace function app.refund_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  pay record;
  inv record;
  uid uuid := auth.uid();
  r public.app_role := app.role();
begin
  if tg_op = 'DELETE' then
    raise exception 'Refunds cannot be deleted' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    select p.invoice_id, p.amount_minor into pay from public.payments p where p.id = new.payment_id and p.clinic_id = new.clinic_id for update;
    if pay.invoice_id is distinct from new.invoice_id then
      raise exception 'That payment belongs to a different invoice' using errcode = '23514';
    end if;
    select i.patient_id, i.state into inv from public.invoices i where i.id = new.invoice_id;
    if inv.state is distinct from 'issued' then
      raise exception 'Refunds can only be requested on issued invoices' using errcode = '23514';
    end if;
    if new.amount_minor > app.refundable_minor(new.payment_id) then
      raise exception 'That is more than can still be refunded on this payment' using errcode = '23514';
    end if;
    new.patient_id := inv.patient_id;
    new.status := 'pending';
    new.decided_by := null; new.decided_at := null; new.decision_note := null;
    if uid is not null then
      new.requested_by := uid;
      new.requested_at := now();
    end if;
    return new;
  end if;

  -- UPDATE: only a pending request can change, and only its decision fields.
  if old.status <> 'pending' then
    raise exception 'This request has already been decided' using errcode = '42501';
  end if;
  if (new.clinic_id, new.invoice_id, new.payment_id, new.patient_id, new.amount_minor, new.reason, new.requested_by, new.requested_at)
     is distinct from
     (old.clinic_id, old.invoice_id, old.payment_id, old.patient_id, old.amount_minor, old.reason, old.requested_by, old.requested_at) then
    raise exception 'A refund request cannot be edited; cancel it and ask again' using errcode = '42501';
  end if;
  if new.status = 'pending' then
    raise exception 'Nothing to change' using errcode = '23514';
  end if;
  if new.status = 'cancelled' then
    if uid is not null and uid <> old.requested_by and r is distinct from 'admin' then
      raise exception 'Only the person who asked, or an administrator, can cancel a request' using errcode = '42501';
    end if;
    new.decided_by := null; new.decided_at := null;
    return new;
  end if;
  -- approve / decline
  if uid is not null then
    if r is distinct from 'admin' then
      raise exception 'Only an administrator can approve or decline a refund' using errcode = '42501';
    end if;
    if uid = old.requested_by then
      raise exception 'A refund must be approved by someone other than the person who asked for it' using errcode = '42501';
    end if;
    new.decided_by := uid;
  end if;
  new.decided_at := now();
  return new;
end $$;
create trigger refund_rules before insert or update or delete on public.refunds
  for each row execute function app.refund_rules();
create trigger audit_row after insert or update on public.refunds for each row execute function app.audit_row();

alter table public.refunds enable row level security;
revoke all on public.refunds from anon, authenticated;
grant select, insert, update on public.refunds to authenticated;
create policy refunds_select on public.refunds for select to authenticated
  using (clinic_id = (select app.clinic_id()) and (select app.has_role('admin', 'receptionist')));
create policy refunds_insert on public.refunds for insert to authenticated
  with check (clinic_id = (select app.clinic_id()) and (select app.has_role('admin', 'receptionist')));
create policy refunds_update on public.refunds for update to authenticated
  using (clinic_id = (select app.clinic_id()) and (select app.has_role('admin', 'receptionist')))
  with check (clinic_id = (select app.clinic_id()));

-- invoice_balances: patient_paid is now NET of approved refunds; refunded_minor is shown separately.
drop view public.invoice_balances;
create view public.invoice_balances with (security_invoker = true) as
select
  i.id as invoice_id,
  i.clinic_id,
  i.patient_id,
  i.appointment_id,
  i.number,
  i.currency,
  i.state,
  i.insurance_status,
  i.issued_at,
  i.created_at,
  f.total_minor,
  f.patient_paid_minor,
  f.refunded_minor,
  f.claimed_minor as insurance_claimed_minor,
  case when i.insurance_status = 'settled' then i.insurance_paid_minor else 0 end::bigint as insurance_paid_minor,
  case when i.insurance_status = 'settled' then f.claimed_minor - i.insurance_paid_minor else 0 end::bigint
    as insurance_adjustment_minor,
  f.responsibility_minor as patient_responsibility_minor,
  case when i.state = 'issued'
    then case when i.insurance_status = 'settled'
      then f.total_minor - f.claimed_minor - f.patient_paid_minor
      else f.total_minor - f.patient_paid_minor end
    else 0 end::bigint as balance_due_minor,
  case when i.state = 'issued' then greatest(0, f.responsibility_minor - f.patient_paid_minor) else 0 end::bigint
    as patient_due_now_minor,
  app.invoice_payment_status(i.state, f.total_minor, f.patient_paid_minor, i.insurance_status, f.claimed_minor)
    as payment_status
from public.invoices i
cross join lateral (
  select
    t.total_minor,
    (p.received_minor - p.refunded_minor)::bigint as patient_paid_minor,
    p.refunded_minor,
    c.claimed_minor,
    case when i.insurance_status in ('pending', 'settled') then t.total_minor - c.claimed_minor else t.total_minor end
      as responsibility_minor
  from
    (select coalesce(sum(l.quantity::bigint * l.unit_price_minor), 0)::bigint as total_minor
       from public.invoice_lines l where l.invoice_id = i.id) t,
    (select coalesce(sum(pm.amount_minor), 0)::bigint as received_minor,
            app.approved_refunds_minor(i.id) as refunded_minor
       from public.payments pm where pm.invoice_id = i.id) p,
    (select case when i.insurance_status = 'none' then 0 else i.insurance_claimed_minor end::bigint as claimed_minor) c
) f;
revoke all on public.invoice_balances from anon, authenticated;
grant select on public.invoice_balances to authenticated;

revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated;
