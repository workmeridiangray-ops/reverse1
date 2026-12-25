create table registrations (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, section_id uuid not null, term_id uuid not null, course_id uuid not null,
  status text not null check (status in ('pending_approval','enrolled','waitlisted','dropped','withdrawn','rejected')), waitlist_position int, is_repeat boolean not null default false,
  override_by uuid references users(id), override_reason text, approved_by uuid references users(id), credits int not null, late_enrolled_on date, dropped_on date, reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id),
  foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (section_id, tenant_id) references sections(id, tenant_id),
  foreign key (term_id, tenant_id) references terms(id, tenant_id), foreign key (course_id, tenant_id) references courses(id, tenant_id));
create unique index registrations_live on registrations(student_id, term_id, course_id) where status in ('pending_approval','enrolled','waitlisted');
create index registrations_section on registrations(section_id, status);
create table timetable_slots (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), term_id uuid not null, section_id uuid not null, room_id uuid not null, faculty_membership_id uuid not null,
  weekday int not null check (weekday between 1 and 7), starts time not null, ends time not null, created_at timestamptz not null default now(), unique (id, tenant_id), check (ends > starts),
  foreign key (term_id, tenant_id) references terms(id, tenant_id), foreign key (section_id, tenant_id) references sections(id, tenant_id), foreign key (room_id, tenant_id) references rooms(id, tenant_id),
  foreign key (faculty_membership_id, tenant_id) references memberships(id, tenant_id),
  exclude using gist (term_id with =, room_id with =, weekday with =, tsrange(('2000-01-01'::date + starts), ('2000-01-01'::date + ends)) with &&),
  exclude using gist (term_id with =, faculty_membership_id with =, weekday with =, tsrange(('2000-01-01'::date + starts), ('2000-01-01'::date + ends)) with &&),
  exclude using gist (term_id with =, section_id with =, weekday with =, tsrange(('2000-01-01'::date + starts), ('2000-01-01'::date + ends)) with &&));
create table class_sessions (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), section_id uuid not null, slot_id uuid, held_on date not null, topic text,
  status text not null default 'held' check (status in ('held','cancelled')), cancel_reason text, substitute_membership_id uuid, taken_by uuid references users(id), created_at timestamptz not null default now(),
  unique (id, tenant_id), unique (section_id, held_on, slot_id), foreign key (section_id, tenant_id) references sections(id, tenant_id), foreign key (slot_id, tenant_id) references timetable_slots(id, tenant_id),
  foreign key (substitute_membership_id, tenant_id) references memberships(id, tenant_id));
create table attendance (tenant_id uuid not null references tenants(id), session_id uuid not null, student_id uuid not null, status text not null check (status in ('present','absent','late','excused')),
  marked_by uuid references users(id), corrected_by uuid references users(id), correction_reason text, corrected_at timestamptz, updated_at timestamptz not null default now(), primary key (session_id, student_id),
  foreign key (session_id, tenant_id) references class_sessions(id, tenant_id), foreign key (student_id, tenant_id) references students(id, tenant_id));
create table notices (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), section_id uuid, title text not null, body text not null,
  audience text not null default 'all' check (audience in ('all','students','staff','section')), published_at timestamptz not null default now(), created_by uuid references users(id), foreign key (section_id, tenant_id) references sections(id, tenant_id));
