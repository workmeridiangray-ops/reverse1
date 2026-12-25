create table campuses (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), code text not null, name text not null, address text, city text, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, code));
create table schools (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), code text not null, name text not null, dean text, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, code));
create table departments (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), school_id uuid, campus_id uuid, code text not null, name text not null, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, code),
  foreign key (school_id, tenant_id) references schools(id, tenant_id), foreign key (campus_id, tenant_id) references campuses(id, tenant_id));
alter table memberships add foreign key (department_id, tenant_id) references departments(id, tenant_id);
create table regulations (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), code text not null, version int not null default 1, title text not null, effective_from date not null,
  status text not null default 'draft' check (status in ('draft','active','retired')), min_credits_per_term int not null default 12, max_credits_per_term int not null default 24,
  attendance_min_pct numeric(5,2) not null default 75, pass_total_pct numeric(5,2) not null default 40, pass_external_pct numeric(5,2) not null default 0, grade_scale jsonb not null,
  gpa_decimals int not null default 2, repeat_policy text not null default 'latest' check (repeat_policy in ('latest','best')), moderation_required boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (id, tenant_id), unique (tenant_id, code, version));
create table programmes (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), department_id uuid not null, campus_id uuid, code text not null, name text not null,
  level text not null default 'undergraduate' check (level in ('diploma','undergraduate','postgraduate','doctoral')), duration_terms int not null check (duration_terms between 1 and 16), credits_required int not null check (credits_required > 0),
  active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, code),
  foreign key (department_id, tenant_id) references departments(id, tenant_id), foreign key (campus_id, tenant_id) references campuses(id, tenant_id));
create table batches (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), programme_id uuid not null, regulation_id uuid not null, name text not null, intake_year int not null,
  active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, programme_id, intake_year),
  foreign key (programme_id, tenant_id) references programmes(id, tenant_id), foreign key (regulation_id, tenant_id) references regulations(id, tenant_id));
create table terms (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), name text not null, starts_on date not null, ends_on date not null,
  status text not null default 'planned' check (status in ('planned','registration','running','closed')), registration_opens date, registration_closes date, add_drop_closes date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, name), check (ends_on > starts_on));
create table courses (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), department_id uuid not null, code text not null, title text not null, credits int not null check (credits between 0 and 12),
  kind text not null default 'theory' check (kind in ('theory','lab','project','elective')), description text, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, code), foreign key (department_id, tenant_id) references departments(id, tenant_id));
create table course_prerequisites (tenant_id uuid not null references tenants(id), course_id uuid not null, prerequisite_id uuid not null, primary key (course_id, prerequisite_id), check (course_id <> prerequisite_id),
  foreign key (course_id, tenant_id) references courses(id, tenant_id), foreign key (prerequisite_id, tenant_id) references courses(id, tenant_id));
create table programme_courses (tenant_id uuid not null references tenants(id), programme_id uuid not null, regulation_id uuid not null, course_id uuid not null, term_no int not null check (term_no >= 1), mandatory boolean not null default true,
  primary key (programme_id, regulation_id, course_id), foreign key (programme_id, tenant_id) references programmes(id, tenant_id), foreign key (regulation_id, tenant_id) references regulations(id, tenant_id), foreign key (course_id, tenant_id) references courses(id, tenant_id));
create table rooms (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), campus_id uuid not null, code text not null, name text not null,
  kind text not null default 'classroom' check (kind in ('classroom','lab','hall','seminar')), capacity int not null check (capacity > 0), active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (tenant_id, campus_id, code), foreign key (campus_id, tenant_id) references campuses(id, tenant_id));
create table offerings (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), term_id uuid not null, course_id uuid not null, created_at timestamptz not null default now(),
  unique (id, tenant_id), unique (term_id, course_id), foreign key (term_id, tenant_id) references terms(id, tenant_id), foreign key (course_id, tenant_id) references courses(id, tenant_id));
create table sections (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), offering_id uuid not null, code text not null, capacity int not null check (capacity >= 0),
  enrolled int not null default 0 check (enrolled >= 0), faculty_membership_id uuid, status text not null default 'open' check (status in ('open','closed','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), version int not null default 1, unique (id, tenant_id), unique (offering_id, code), check (enrolled <= capacity),
  foreign key (offering_id, tenant_id) references offerings(id, tenant_id), foreign key (faculty_membership_id, tenant_id) references memberships(id, tenant_id));
