create table students (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_no text not null, full_name text not null, email citext, phone text, dob date, gender text, address text,
  guardian_name text, guardian_phone text, status text not null default 'active' check (status in ('active','deferred','transferred','withdrawn','graduated','alumni')), adviser_membership_id uuid, identity_verified boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, student_no),
  foreign key (adviser_membership_id, tenant_id) references memberships(id, tenant_id));
alter table memberships add foreign key (student_id, tenant_id) references students(id, tenant_id);
alter table memberships add foreign key (guardian_of, tenant_id) references students(id, tenant_id);
create table enrolments (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, programme_id uuid not null, batch_id uuid not null, campus_id uuid,
  starts_on date not null, ends_on date, status text not null default 'active' check (status in ('active','transferred_out','withdrawn','graduated','deferred')), current_term_no int not null default 1,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id),
  foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (programme_id, tenant_id) references programmes(id, tenant_id), foreign key (batch_id, tenant_id) references batches(id, tenant_id), foreign key (campus_id, tenant_id) references campuses(id, tenant_id));
create unique index enrolments_one_open on enrolments(student_id) where status in ('active','deferred');
create table student_accommodations (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, category text not null, details text not null,
  recorded_by uuid references users(id), created_at timestamptz not null default now(), foreign key (student_id, tenant_id) references students(id, tenant_id));
create table service_requests (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null,
  kind text not null check (kind in ('bonafide','transcript','id_card','record_correction','deferment','transfer','withdrawal','other')), details text not null,
  status text not null default 'submitted' check (status in ('submitted','in_review','approved','rejected','completed','cancelled')), decided_by uuid references users(id), decision_reason text, decided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), foreign key (student_id, tenant_id) references students(id, tenant_id));
create table admission_cycles (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), name text not null, intake_year int not null, opens_on date not null, closes_on date not null,
  status text not null default 'open' check (status in ('draft','open','closed')), application_fee_minor bigint not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, name));
create table seat_matrix (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), cycle_id uuid not null, programme_id uuid not null, category text not null,
  seats int not null check (seats >= 0), offered int not null default 0 check (offered >= 0), deposit_minor bigint not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (cycle_id, programme_id, category), check (offered <= seats),
  foreign key (cycle_id, tenant_id) references admission_cycles(id, tenant_id), foreign key (programme_id, tenant_id) references programmes(id, tenant_id));
create table enquiries (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), name text not null, email citext, phone text, programme_id uuid, message text,
  status text not null default 'new' check (status in ('new','contacted','applied','closed')), created_at timestamptz not null default now(), foreign key (programme_id, tenant_id) references programmes(id, tenant_id));
create table applications (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), cycle_id uuid not null, programme_id uuid not null, category text not null,
  applicant_name text not null, applicant_email citext not null, applicant_phone text, dob date, assessment_score numeric(6,2), merit_score numeric(6,2), merit_rank int,
  status text not null default 'submitted' check (status in ('draft','submitted','under_review','shortlisted','waitlisted','offered','accepted','enrolled','rejected','declined','withdrawn')),
  review_note text, decided_by uuid references users(id), student_id uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1,
  unique (id, tenant_id), unique (cycle_id, programme_id, applicant_email),
  foreign key (cycle_id, tenant_id) references admission_cycles(id, tenant_id), foreign key (programme_id, tenant_id) references programmes(id, tenant_id), foreign key (student_id, tenant_id) references students(id, tenant_id));
create table application_documents (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), application_id uuid not null, label text not null, required boolean not null default true,
  file_id uuid, status text not null default 'pending' check (status in ('pending','uploaded','verified','rejected')), verified_by uuid references users(id), note text,
  foreign key (application_id, tenant_id) references applications(id, tenant_id), foreign key (file_id, tenant_id) references files(id, tenant_id));
create table offers (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), application_id uuid not null, seat_matrix_id uuid not null,
  status text not null default 'open' check (status in ('open','accepted','declined','expired','withdrawn')), expires_on date not null, deposit_minor bigint not null default 0,
  deposit_status text not null default 'none' check (deposit_status in ('none','due','paid','refunded','forfeited')), decided_at timestamptz, created_at timestamptz not null default now(), unique (id, tenant_id),
  foreign key (application_id, tenant_id) references applications(id, tenant_id), foreign key (seat_matrix_id, tenant_id) references seat_matrix(id, tenant_id));
create unique index offers_one_open on offers(application_id) where status in ('open','accepted');
