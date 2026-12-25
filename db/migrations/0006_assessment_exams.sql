create table assessment_components (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), section_id uuid not null, name text not null, kind text not null check (kind in ('internal','external')),
  weight_pct numeric(5,2) not null check (weight_pct > 0 and weight_pct <= 100), max_marks numeric(6,2) not null check (max_marks > 0), created_at timestamptz not null default now(),
  unique (id, tenant_id), unique (section_id, name), foreign key (section_id, tenant_id) references sections(id, tenant_id));
create table section_assessments (tenant_id uuid not null references tenants(id), section_id uuid primary key, regulation_id uuid not null,
  status text not null default 'marks_entry' check (status in ('marks_entry','submitted','moderated','approved','published')), submitted_by uuid references users(id), submitted_at timestamptz,
  moderated_by uuid references users(id), moderated_at timestamptz, moderation_note text, approved_by uuid references users(id), approved_at timestamptz, published_by uuid references users(id), published_at timestamptz,
  version int not null default 1, updated_at timestamptz not null default now(), unique (section_id, tenant_id), foreign key (section_id, tenant_id) references sections(id, tenant_id), foreign key (regulation_id, tenant_id) references regulations(id, tenant_id));
create trigger section_assessments_touch before update on section_assessments for each row execute function touch_row();
create table marks (tenant_id uuid not null references tenants(id), component_id uuid not null, student_id uuid not null, state text not null default 'entered' check (state in ('entered','absent','withheld')),
  marks numeric(6,2) check (marks >= 0), moderated_marks numeric(6,2) check (moderated_marks >= 0), locked boolean not null default false, entered_by uuid references users(id),
  updated_at timestamptz not null default now(), version int not null default 1, primary key (component_id, student_id),
  foreign key (component_id, tenant_id) references assessment_components(id, tenant_id), foreign key (student_id, tenant_id) references students(id, tenant_id), check ((state = 'entered') = (marks is not null)));
create trigger marks_touch before update on marks for each row execute function touch_row();
create function marks_lock_guard() returns trigger language plpgsql as $$ begin
  if tg_op in ('UPDATE','DELETE') and old.locked then raise exception 'marks are locked after publication; use revaluation' using errcode = '42501'; end if; return coalesce(new, old); end $$;
create trigger marks_lock before update or delete on marks for each row execute function marks_lock_guard();
create table results (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, section_id uuid not null, registration_id uuid not null, term_id uuid not null, course_id uuid not null,
  regulation_id uuid not null, credits int not null, total_pct numeric(6,2), grade text, grade_points numeric(4,2), outcome text not null check (outcome in ('pass','fail','absent','withheld','incomplete')),
  state text not null default 'computed' check (state in ('computed','published')), revision int not null default 1, published_at timestamptz, created_at timestamptz not null default now(),
  unique (id, tenant_id), unique (student_id, section_id), foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (section_id, tenant_id) references sections(id, tenant_id),
  foreign key (registration_id, tenant_id) references registrations(id, tenant_id), foreign key (term_id, tenant_id) references terms(id, tenant_id), foreign key (course_id, tenant_id) references courses(id, tenant_id),
  foreign key (regulation_id, tenant_id) references regulations(id, tenant_id));
create table result_history (id bigserial primary key, tenant_id uuid not null references tenants(id), result_id uuid not null, revision int not null, snapshot jsonb not null, reason text not null, changed_by uuid references users(id), at timestamptz not null default now());
create trigger result_history_ro before update or delete on result_history for each row execute function deny_change();
create table revaluations (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), result_id uuid not null, student_id uuid not null, reason text not null, fee_minor bigint not null default 0,
  status text not null default 'requested' check (status in ('requested','accepted','rejected','completed')), decided_by uuid references users(id), decision_reason text, old_total_pct numeric(6,2), new_total_pct numeric(6,2),
  created_at timestamptz not null default now(), unique (id, tenant_id), foreign key (result_id, tenant_id) references results(id, tenant_id), foreign key (student_id, tenant_id) references students(id, tenant_id));
create unique index revaluations_open on revaluations(result_id) where status in ('requested','accepted');
create table transcript_issues (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, version int not null, snapshot jsonb not null,
  issued_by uuid references users(id), created_at timestamptz not null default now(), unique (student_id, version), foreign key (student_id, tenant_id) references students(id, tenant_id));
create table exams (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), term_id uuid not null, section_id uuid not null, room_id uuid not null, exam_date date not null, starts time not null, ends time not null,
  created_at timestamptz not null default now(), unique (id, tenant_id), unique (section_id), check (ends > starts), foreign key (term_id, tenant_id) references terms(id, tenant_id),
  foreign key (section_id, tenant_id) references sections(id, tenant_id), foreign key (room_id, tenant_id) references rooms(id, tenant_id),
  exclude using gist (room_id with =, tsrange((exam_date + starts), (exam_date + ends)) with &&));
create table exam_seats (tenant_id uuid not null references tenants(id), exam_id uuid not null, student_id uuid not null, seat_no int not null, primary key (exam_id, student_id), unique (exam_id, seat_no),
  foreign key (exam_id, tenant_id) references exams(id, tenant_id), foreign key (student_id, tenant_id) references students(id, tenant_id));
create table exam_exceptions (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, term_id uuid not null, reason text not null,
  approved_by uuid not null references users(id), created_at timestamptz not null default now(), unique (student_id, term_id), foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (term_id, tenant_id) references terms(id, tenant_id));
create table hall_tickets (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, term_id uuid not null, version int not null,
  status text not null default 'active' check (status in ('active','superseded','withheld')), eligible boolean not null, reasons jsonb not null default '[]', entries jsonb not null default '[]',
  issued_by uuid references users(id), created_at timestamptz not null default now(), unique (student_id, term_id, version), foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (term_id, tenant_id) references terms(id, tenant_id));
create table graduations (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, enrolment_id uuid not null,
  status text not null default 'review' check (status in ('review','approved','awarded','blocked')), cgpa numeric(4,2), credits_earned int, blockers jsonb not null default '[]', approved_by uuid references users(id),
  award_reference text, decided_at timestamptz, created_at timestamptz not null default now(), unique (student_id, enrolment_id),
  foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (enrolment_id, tenant_id) references enrolments(id, tenant_id));
