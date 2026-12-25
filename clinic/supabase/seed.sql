-- Local development + test seed. NOT for production.
-- Two clinics so tests can prove nothing leaks between them.
-- Every demo account's password: tendwell-demo-pass
--
-- Clinic A  Cedar Lane Clinic   Europe/London     GBP
-- Clinic B  Northgate Health    America/New_York  USD

-- ---------------------------------------------------------------------------
-- Auth users
-- ---------------------------------------------------------------------------
create or replace function pg_temp.mk_user(p_id uuid, p_email text) returns void language plpgsql as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, email_change_token_current,
    recovery_token, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('tendwell-demo-pass', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(),
    '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text,
          jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true),
          'email', now(), now(), now());
end $$;

select pg_temp.mk_user('a0000000-0000-4000-8000-000000000001', 'admin@cedarlane.test');
select pg_temp.mk_user('a0000000-0000-4000-8000-000000000002', 'dr.okafor@cedarlane.test');
select pg_temp.mk_user('a0000000-0000-4000-8000-000000000003', 'dr.lindqvist@cedarlane.test');
select pg_temp.mk_user('a0000000-0000-4000-8000-000000000004', 'desk@cedarlane.test');
select pg_temp.mk_user('a0000000-0000-4000-8000-000000000005', 'lab@cedarlane.test');
select pg_temp.mk_user('a0000000-0000-4000-8000-000000000006', 'pharmacy@cedarlane.test');
select pg_temp.mk_user('a0000000-0000-4000-8000-000000000007', 'amal.haddad@patient.test');
select pg_temp.mk_user('a0000000-0000-4000-8000-000000000008', 'former.desk@cedarlane.test');
select pg_temp.mk_user('b0000000-0000-4000-8000-000000000001', 'admin@northgate.test');
select pg_temp.mk_user('b0000000-0000-4000-8000-000000000002', 'dr.reyes@northgate.test');
select pg_temp.mk_user('b0000000-0000-4000-8000-000000000004', 'desk@northgate.test');
select pg_temp.mk_user('b0000000-0000-4000-8000-000000000007', 'jon.price@patient.test');

-- ---------------------------------------------------------------------------
-- Clinics, staff, rooms
-- ---------------------------------------------------------------------------
insert into public.clinics (id, name, timezone, currency, consent_form_version) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Cedar Lane Clinic', 'Europe/London', 'GBP', 'v2'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Northgate Health', 'America/New_York', 'USD', 'v1');

insert into public.profiles (id, clinic_id, role, full_name, active) values
  ('a0000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'admin', 'Priya Natarajan', true),
  ('a0000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'doctor', 'Dr. Chidi Okafor', true),
  ('a0000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'doctor', 'Dr. Maja Lindqvist', true),
  ('a0000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'receptionist', 'Tomás Ferreira', true),
  ('a0000000-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000000', 'lab', 'Hana Sato', true),
  ('a0000000-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000000', 'pharmacist', 'Yusuf Demir', true),
  ('a0000000-0000-4000-8000-000000000007', 'aaaaaaaa-0000-4000-8000-000000000000', 'patient', 'Amal Haddad', true),
  ('a0000000-0000-4000-8000-000000000008', 'aaaaaaaa-0000-4000-8000-000000000000', 'receptionist', 'Former Desk', false),
  ('b0000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'admin', 'Grace Whitfield', true),
  ('b0000000-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000000', 'doctor', 'Dr. Luis Reyes', true),
  ('b0000000-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000000', 'receptionist', 'Dana Kim', true),
  ('b0000000-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000000', 'patient', 'Jon Price', true);

insert into public.rooms (id, clinic_id, name, kind, out_of_service) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'Room 1', 'consult', false),
  ('a1000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'Room 2', 'consult', false),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'Room 3', 'procedure', false),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'Room 4', 'consult', true),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'Exam A', 'consult', false);

-- ---------------------------------------------------------------------------
-- Patients (MRNs assigned by trigger)
-- ---------------------------------------------------------------------------
insert into public.patients (id, clinic_id, given_name, family_name, date_of_birth, sex_at_birth, phone, email,
                             auth_user_id, consent_treatment_at, consent_data_processing_at, consent_communication, consent_version)
values
  ('a2000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'Amal', 'Haddad', '1984-05-12', 'female',
   '+44 7700 900101', 'amal.haddad@patient.test', 'a0000000-0000-4000-8000-000000000007', now() - interval '200 days', now() - interval '200 days', true, 'v2'),
  ('a2000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'George', 'Mensah', '1951-11-30', 'male',
   '+44 7700 900102', null, null, now() - interval '30 days', now() - interval '30 days', false, 'v2'),
  ('a2000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'Lena', 'Novak', '1996-02-03', 'female',
   null, 'lena.novak@example.test', null, now() - interval '400 days', now() - interval '400 days', true, 'v1'),
  ('a2000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'Ravi', 'Kapoor', '1978-08-21', 'male',
   '+44 7700 900104', null, null, now() - interval '10 days', now() - interval '10 days', false, 'v2'),
  ('a2000000-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000000', 'Sofia', 'Marin', '2015-06-14', 'female',
   '+44 7700 900105', null, null, null, null, false, null),
  ('a2000000-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000000', 'Owen', 'Byrne', '1969-01-09', 'male',
   '+44 7700 900106', null, null, now() - interval '90 days', now() - interval '90 days', true, 'v2'),
  ('a2000000-0000-4000-8000-000000000007', 'aaaaaaaa-0000-4000-8000-000000000000', 'Ines', 'Duarte', '1990-12-01', 'female',
   null, null, null, now() - interval '5 days', now() - interval '5 days', false, 'v2'),
  ('b2000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'Jon', 'Price', '1988-03-17', 'male',
   '+1 555 0100', 'jon.price@patient.test', 'b0000000-0000-4000-8000-000000000007', now() - interval '60 days', now() - interval '60 days', true, 'v1'),
  ('b2000000-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000000', 'Maria', 'Alvarez', '1972-07-04', 'female',
   '+1 555 0101', null, null, now() - interval '60 days', now() - interval '60 days', false, 'v1');

-- ---------------------------------------------------------------------------
-- Appointments
-- ---------------------------------------------------------------------------
-- Times are relative to "now" (rounded to 5 minutes) so the demo board always
-- shows a live morning: someone in the room, people waiting, one late arrival.
create or replace function pg_temp.mk_appt(p_id uuid, p_clinic uuid, p_patient uuid, p_doctor uuid, p_room uuid,
                                           p_offset_min int, p_minutes int, p_reason text)
returns void language sql as $$
  insert into public.appointments (id, clinic_id, patient_id, doctor_id, room_id, starts_at, ends_at, reason)
  select p_id, p_clinic, p_patient, p_doctor, p_room, t, t + make_interval(mins => p_minutes), p_reason
  from (select date_bin('5 minutes', now(), timestamptz '2000-01-01') + make_interval(mins => p_offset_min) as t) x
$$;

-- Clinic A. Dr Okafor (...02) and Dr Lindqvist (...03).
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001',
  -1440, 20, 'Blood pressure review');                                        -- yesterday, completed, note unsigned
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001',
  -40, 20, 'Follow-up: fatigue');                                              -- completed, still owes
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001',
  -15, 20, 'Palpitations');                                                    -- with doctor, critical
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000002',
  0, 30, 'Knee pain');                                                         -- waiting 18 min
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000002',
  30, 20, 'Repeat prescription');                                              -- waiting 4 min (early)
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000003',
  -20, 15, 'Vaccination');                                                     -- expected, late, no consent
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000007', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000003', null,
  60, 20, 'New patient');
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000008', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000002',
  240, 20, 'Results discussion');
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000009', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001',
  120, 20, 'Dressing change');
select pg_temp.mk_appt('a3000000-0000-4000-8000-000000000010', 'aaaaaaaa-0000-4000-8000-000000000000',
  'a2000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000002',
  1440, 20, 'Follow-up');                                                      -- tomorrow

-- Clinic B.
select pg_temp.mk_appt('b3000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000',
  'b2000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000001',
  -10, 20, 'Annual physical');
select pg_temp.mk_appt('b3000000-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000000',
  'b2000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000001',
  60, 20, 'Back pain');

-- Move visits through the state machine (the trigger enforces every step).
update public.appointments set status = 'arrived' where id in (
  'a3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000003',
  'a3000000-0000-4000-8000-000000000004', 'a3000000-0000-4000-8000-000000000005', 'b3000000-0000-4000-8000-000000000001');
update public.appointments set status = 'in_room' where id in (
  'a3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000003');
update public.appointments set status = 'completed' where id in (
  'a3000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002');
-- Realistic timestamps (status unchanged, so no transition check fires).
update public.appointments set checked_in_at = starts_at - interval '8 minutes', roomed_at = starts_at + interval '2 minutes',
  completed_at = ends_at where status = 'completed';
update public.appointments set checked_in_at = now() - interval '25 minutes', roomed_at = now() - interval '6 minutes'
  where id = 'a3000000-0000-4000-8000-000000000003';
update public.appointments set checked_in_at = now() - interval '18 minutes' where id = 'a3000000-0000-4000-8000-000000000004';
update public.appointments set checked_in_at = now() - interval '4 minutes' where id = 'a3000000-0000-4000-8000-000000000005';

-- ---------------------------------------------------------------------------
-- Consultations
-- ---------------------------------------------------------------------------
-- Yesterday's note left unsigned (carried over), today's signed note, and a critical one.
insert into public.consultations (id, clinic_id, appointment_id, patient_id, doctor_id, subjective, objective, assessment, plan)
values ('a4000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a3000000-0000-4000-8000-000000000001',
        'a2000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002',
        'Home readings 150s/90s.', 'BP 152/94 seated.', '', '');

insert into public.consultations (id, clinic_id, appointment_id, patient_id, doctor_id, subjective, objective, assessment, plan,
                                  signed_at, signed_by)
values ('a4000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'a3000000-0000-4000-8000-000000000002',
        'a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
        'Tired for 3 weeks.', 'Pale conjunctivae.', 'Possible anaemia.', 'FBC, ferritin. Review in 1 week.',
        now() - interval '1 hour', 'a0000000-0000-4000-8000-000000000002');

insert into public.consultations (id, clinic_id, appointment_id, patient_id, doctor_id, subjective, objective, assessment, plan,
                                  is_critical, critical_reason)
values ('a4000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'a3000000-0000-4000-8000-000000000003',
        'a2000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002',
        'Palpitations since this morning.', 'Irregular pulse 128.', '', '',
        true, 'Irregular pulse 128 - ECG now');

insert into public.consultations (id, clinic_id, patient_id, doctor_id, subjective, assessment, plan, signed_at, signed_by)
values ('b4000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'b2000000-0000-4000-8000-000000000001',
        'b0000000-0000-4000-8000-000000000002', 'Clinic B private note.', 'Well.', 'Routine.', now(), 'b0000000-0000-4000-8000-000000000002');

insert into public.prescriptions (id, clinic_id, consultation_id, patient_id, prescriber_id, drug_name, dose, route, frequency,
                                  duration_days, status)
values ('a5000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a4000000-0000-4000-8000-000000000002',
        'a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
        'Ferrous sulfate', '200 mg', 'oral', 'twice daily', 30, 'active'),
       ('a5000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', null,
        'a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
        'Draft drug', '1 tab', 'oral', 'daily', 7, 'draft');

-- ---------------------------------------------------------------------------
-- Invoices
-- ---------------------------------------------------------------------------
-- A: Amal (today, completed) - 80.00 consult + 2 x 12.50 test - insured 70.00 pending, paid 20.00 of her 35.00 share.
insert into public.invoices (id, clinic_id, patient_id, appointment_id)
values ('a6000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000',
        'a2000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002');
insert into public.invoice_lines (clinic_id, invoice_id, description, quantity, unit_price_minor) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'a6000000-0000-4000-8000-000000000001', 'Follow-up consultation', 1, 8000),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'a6000000-0000-4000-8000-000000000001', 'Point-of-care test', 2, 1250);
update public.invoices set state = 'issued', insurance_status = 'pending', insurer_name = 'Meridian Mutual',
  insurance_claimed_minor = 7000 where id = 'a6000000-0000-4000-8000-000000000001';
insert into public.payments (clinic_id, invoice_id, amount_minor, method)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'a6000000-0000-4000-8000-000000000001', 2000, 'card');

-- A: George (yesterday) - 60.00, insured 50.00, insurer settled for 42.00, patient paid 10.00 => paid.
insert into public.invoices (id, clinic_id, patient_id, appointment_id)
values ('a6000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000',
        'a2000000-0000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000001');
insert into public.invoice_lines (clinic_id, invoice_id, description, quantity, unit_price_minor) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'a6000000-0000-4000-8000-000000000002', 'Review consultation', 1, 6000);
update public.invoices set state = 'issued', insurance_status = 'pending', insurer_name = 'Meridian Mutual',
  insurance_claimed_minor = 5000 where id = 'a6000000-0000-4000-8000-000000000002';
insert into public.payments (clinic_id, invoice_id, amount_minor, method)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'a6000000-0000-4000-8000-000000000002', 1000, 'cash');
update public.invoices set insurance_status = 'settled', insurance_paid_minor = 4200
  where id = 'a6000000-0000-4000-8000-000000000002';

-- A: draft invoice for Ravi (in room now).
insert into public.invoices (id, clinic_id, patient_id, appointment_id)
values ('a6000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000',
        'a2000000-0000-4000-8000-000000000004', 'a3000000-0000-4000-8000-000000000003');
insert into public.invoice_lines (clinic_id, invoice_id, description, quantity, unit_price_minor) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'a6000000-0000-4000-8000-000000000003', 'Consultation', 1, 8000);

-- B: Jon - 150.00, unpaid.
insert into public.invoices (id, clinic_id, patient_id, appointment_id)
values ('b6000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000',
        'b2000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000001');
insert into public.invoice_lines (clinic_id, invoice_id, description, quantity, unit_price_minor) values
  ('bbbbbbbb-0000-4000-8000-000000000000', 'b6000000-0000-4000-8000-000000000001', 'Annual physical', 1, 15000);
update public.invoices set state = 'issued' where id = 'b6000000-0000-4000-8000-000000000001';


-- ===========================================================================
-- Phase 2: allergies and laboratory
-- Reference ranges below are PLACEHOLDERS (reviewed_at is null) and must be
-- replaced by ranges a clinician or the laboratory has signed off.
-- ===========================================================================
insert into public.patient_allergies (id, clinic_id, patient_id, kind, allergen, allergen_class, severity, reaction, recorded_by) values
  ('c1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000001',
   'allergy', 'Penicillin', 'penicillin', 'severe', 'Facial swelling and rash', 'a0000000-0000-4000-8000-000000000002'),
  ('c1000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000002',
   'nkda', null, null, null, null, 'a0000000-0000-4000-8000-000000000002'),
  ('c1000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000006',
   'allergy', 'Ibuprofen', 'nsaid', 'moderate', 'Wheeze', 'a0000000-0000-4000-8000-000000000002'),
  ('c1000000-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000000', 'b2000000-0000-4000-8000-000000000001',
   'nkda', null, null, null, null, 'b0000000-0000-4000-8000-000000000002');

insert into public.lab_test_types (id, clinic_id, code, name, unit) values
  ('a7000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'HB', 'Haemoglobin', 'g/dL'),
  ('a7000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'K', 'Potassium', 'mmol/L'),
  ('a7000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'FERR', 'Ferritin', 'ug/L'),
  ('a7000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'GLU', 'Glucose (fasting)', 'mmol/L'),
  ('b7000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'HB', 'Haemoglobin', 'g/dL'),
  ('b7000000-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000000', 'K', 'Potassium', 'mmol/L');

insert into public.lab_reference_ranges (id, clinic_id, test_type_id, sex, age_min_years, age_max_years, low, high, critical_low, critical_high, note) values
  ('a8000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a7000000-0000-4000-8000-000000000001', 'female', 18, 200, 12.0, 15.5, 7.0, 20.0, 'Placeholder, adults'),
  ('a8000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'a7000000-0000-4000-8000-000000000001', 'male',   18, 200, 13.5, 17.5, 7.0, 20.0, 'Placeholder, adults'),
  ('a8000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'a7000000-0000-4000-8000-000000000002', 'any',     0, 200, 3.5, 5.1, 2.8, 6.2, 'Placeholder, all ages'),
  ('a8000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'a7000000-0000-4000-8000-000000000003', 'female', 18, 200, 15, 150, null, null, 'Placeholder, adults'),
  ('a8000000-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000000', 'a7000000-0000-4000-8000-000000000003', 'male',   18, 200, 30, 400, null, null, 'Placeholder, adults'),
  ('a8000000-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000000', 'a7000000-0000-4000-8000-000000000004', 'any',    18, 200, 3.9, 5.5, 2.5, 25.0, 'Placeholder, adults'),
  ('b8000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'b7000000-0000-4000-8000-000000000001', 'female', 18, 200, 12.0, 15.5, 7.0, 20.0, 'Placeholder, adults'),
  ('b8000000-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000000', 'b7000000-0000-4000-8000-000000000001', 'male',   18, 200, 13.5, 17.5, 7.0, 20.0, 'Placeholder, adults'),
  ('b8000000-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000000', 'b7000000-0000-4000-8000-000000000002', 'any',     0, 200, 3.5, 5.1, 2.8, 6.2, 'Placeholder, all ages');

-- Orders are placed by the doctor (via the same table rules), results entered by the lab.
insert into public.lab_orders (id, clinic_id, patient_id, ordered_by, consultation_id, clinical_notes) values
  ('a9000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-000000000002', 'a4000000-0000-4000-8000-000000000002', 'Fatigue: query anaemia'),
  ('a9000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000004',
   'a0000000-0000-4000-8000-000000000002', 'a4000000-0000-4000-8000-000000000003', 'Palpitations: check electrolytes'),
  ('a9000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000002', null, 'Annual glucose'),
  ('b9000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'b2000000-0000-4000-8000-000000000001',
   'b0000000-0000-4000-8000-000000000002', null, 'Annual physical');

insert into public.lab_results (id, clinic_id, order_id, patient_id, test_type_id, unit) values
  ('ca000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a9000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', ''),
  ('ca000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'a9000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000003', ''),
  ('ca000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'a9000000-0000-4000-8000-000000000002', 'a2000000-0000-4000-8000-000000000004', 'a7000000-0000-4000-8000-000000000002', ''),
  ('ca000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'a9000000-0000-4000-8000-000000000003', 'a2000000-0000-4000-8000-000000000002', 'a7000000-0000-4000-8000-000000000004', ''),
  ('cb000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'b9000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', '');

-- Lab enters values: Amal (female) Hb 11.2 -> low, ferritin 9 -> low; Ravi K 6.8 -> CRITICAL high; Jon (male) Hb 14.0 -> normal.
update public.lab_results set value = 11.2, entered_by = 'a0000000-0000-4000-8000-000000000005' where id = 'ca000000-0000-4000-8000-000000000001';
update public.lab_results set value = 9,    entered_by = 'a0000000-0000-4000-8000-000000000005' where id = 'ca000000-0000-4000-8000-000000000002';
update public.lab_results set value = 6.8,  entered_by = 'a0000000-0000-4000-8000-000000000005' where id = 'ca000000-0000-4000-8000-000000000003';
update public.lab_results set value = 14.0, entered_by = 'b0000000-0000-4000-8000-000000000002' where id = 'cb000000-0000-4000-8000-000000000001';
-- The doctor has released Amal's haemoglobin to her; her ferritin is still held back.
update public.lab_results set released_at = now(), released_by = 'a0000000-0000-4000-8000-000000000002' where id = 'ca000000-0000-4000-8000-000000000001';
-- George's sample has been collected, no result yet.
update public.lab_orders set status = 'collected', collected_by = 'a0000000-0000-4000-8000-000000000005' where id = 'a9000000-0000-4000-8000-000000000003';

-- ===========================================================================
-- Phase 3: pharmacy stock, a second prescription to dispense, portal requests
-- Expiry dates are relative to the day the database is seeded.
-- ===========================================================================
update public.prescriptions set drug_classes = '{iron}' where id = 'a5000000-0000-4000-8000-000000000001';

insert into public.prescriptions (id, clinic_id, patient_id, prescriber_id, drug_name, dose, route, frequency, duration_days, drug_classes, status) values
  ('a5000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000006',
   'a0000000-0000-4000-8000-000000000002', 'Paracetamol', '2 tablets', 'oral', 'four times daily', 5, '{paracetamol}', 'active');

insert into public.stock_products (id, clinic_id, name, unit, drug_classes, reorder_level) values
  ('d1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'Amoxicillin 500 mg capsules', 'capsule', '{penicillin}', 50),
  ('d1000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'Ferrous sulfate 200 mg tablets', 'tablet', '{iron}', 60),
  ('d1000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'Paracetamol 500 mg tablets', 'tablet', '{paracetamol}', 100),
  ('d1000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'Ibuprofen 400 mg tablets', 'tablet', '{nsaid}', 80),
  ('e1000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'Paracetamol 500 mg tablets', 'tablet', '{paracetamol}', 50);

-- Ferrous sulfate: F-101 is in date today but runs out 20 days into a 30-day course.
-- Paracetamol: P-1 has expired (still on the shelf), P-3 is quarantined, P-2 is good.
-- Ibuprofen: none in stock at all.
insert into public.stock_batches (id, clinic_id, product_id, batch_number, expiry_date, quantity_received, status, status_note, supplier) values
  ('d2000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'd1000000-0000-4000-8000-000000000002', 'F-101', current_date + 20, 100, 'available', null, 'Northway Pharma'),
  ('d2000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'd1000000-0000-4000-8000-000000000002', 'F-102', current_date + 200, 200, 'available', null, 'Northway Pharma'),
  ('d2000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', 'd1000000-0000-4000-8000-000000000001', 'AMX-7', current_date + 400, 120, 'available', null, 'Northway Pharma'),
  ('d2000000-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000000', 'd1000000-0000-4000-8000-000000000003', 'P-1', current_date - 5, 40, 'available', null, 'Brightside Supply'),
  ('d2000000-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000000', 'd1000000-0000-4000-8000-000000000003', 'P-2', current_date + 300, 300, 'available', null, 'Brightside Supply'),
  ('d2000000-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000000', 'd1000000-0000-4000-8000-000000000003', 'P-3', current_date + 100, 30, 'quarantined', 'Storage temperature alarm: awaiting supplier advice', 'Brightside Supply'),
  ('e2000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000000', 'e1000000-0000-4000-8000-000000000001', 'N-1', current_date + 250, 100, 'available', null, 'Brightside Supply');

-- Amal has asked for a follow-up appointment from the portal; so has Jon (other clinic).
insert into public.appointment_requests (id, clinic_id, patient_id, preferred, reason) values
  ('f1000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000001',
   'Tuesday or Wednesday mornings next week', 'Follow-up after my blood test results'),
  ('f1000000-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000000', 'b2000000-0000-4000-8000-000000000001',
   'Any afternoon', 'Repeat prescription review');

-- Addendum on the signed note (a correction beside the untouched original).
insert into public.consultation_addenda (id, clinic_id, consultation_id, patient_id, author_id, kind, section, body)
values ('fa000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a4000000-0000-4000-8000-000000000002',
        'a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'correction', 'objective',
        'Pallor was in the conjunctivae only; palms were normal.');

-- Messaging: an administrative thread (Amal, recent), a medical thread (Amal, waiting 60 h = overdue),
-- and one in clinic B for isolation. Inserted as the owner so times can be set.
insert into public.message_threads (id, clinic_id, patient_id, category, subject, waiting_since, created_at, last_message_at)
values ('fb000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000001', 'admin',
        'Can I move my appointment?', now() - interval '3 hours', now() - interval '3 hours', now() - interval '3 hours'),
       ('fb000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-000000000001', 'medical',
        'Iron tablets and tea', now() - interval '60 hours', now() - interval '60 hours', now() - interval '60 hours'),
       ('fb000000-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000000', 'b2000000-0000-4000-8000-000000000001', 'admin',
        'Clinic B private question', now() - interval '1 hour', now() - interval '1 hour', now() - interval '1 hour');
insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body, created_at)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'fb000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000007', 'patient',
        'Could I move Thursday''s appointment to the afternoon?', now() - interval '3 hours'),
       ('aaaaaaaa-0000-4000-8000-000000000000', 'fb000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000007', 'patient',
        'Is it okay to take my iron tablets with tea?', now() - interval '60 hours'),
       ('bbbbbbbb-0000-4000-8000-000000000000', 'fb000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000007', 'patient',
        'Clinic B secret message text.', now() - interval '1 hour');
