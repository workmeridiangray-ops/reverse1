-- Second scope review: campus limits, programme transfer, real semester progression, notices and calendar, teaching plan, exam applications, historical marks.

-- 1. Campus limits. A staff member may be tied to one or more campuses; the policies in rls.sql then hide everyone else's records.
create or replace function app_campuses() returns uuid[] language sql stable as $$
  select case when coalesce(current_setting('app.campus_ids', true), '') = '' then null else string_to_array(current_setting('app.campus_ids', true), ',')::uuid[] end $$;
create or replace function campus_ok(c uuid) returns boolean language sql stable as $$ select app_campuses() is null or c is null or c = any(app_campuses()) $$;
alter table invitations add column campus_ids uuid[] not null default '{}';
-- The campus a student currently belongs to: their enrolment's own campus, else the programme's, else the department's. Kept by triggers.
alter table students add column campus_id uuid;
alter table students add foreign key (campus_id, tenant_id) references campuses(id, tenant_id);
create index students_campus on students(tenant_id, campus_id);
create or replace function set_student_campus() returns trigger language plpgsql as $$ begin
  if new.status <> 'transferred_out' then
    update students s set campus_id = coalesce(new.campus_id, (select coalesce(p.campus_id, d.campus_id) from programmes p join departments d on d.id = p.department_id where p.id = new.programme_id))
      where s.id = new.student_id and s.campus_id is distinct from coalesce(new.campus_id, (select coalesce(p.campus_id, d.campus_id) from programmes p join departments d on d.id = p.department_id where p.id = new.programme_id));
  end if; return new; end $$;
create trigger enrolments_campus after insert or update of campus_id, programme_id, status on enrolments for each row execute function set_student_campus();
create or replace function refresh_student_campus() returns trigger language plpgsql as $$ begin
  update students s set campus_id = coalesce(e.campus_id, p.campus_id, d.campus_id) from enrolments e join programmes p on p.id = e.programme_id join departments d on d.id = p.department_id
    where e.student_id = s.id and e.status <> 'transferred_out' and (case when tg_table_name = 'programmes' then p.id else d.id end) = new.id; return new; end $$;
create trigger programmes_campus after update of campus_id, department_id on programmes for each row execute function refresh_student_campus();
create trigger departments_campus after update of campus_id on departments for each row execute function refresh_student_campus();

-- Fill it in for existing students. Row security is lifted for this statement only; rls.sql, which always runs next, forces it again.
alter table students no force row level security; alter table enrolments no force row level security; alter table programmes no force row level security; alter table departments no force row level security;
update students s set campus_id = coalesce(e.campus_id, p.campus_id, d.campus_id) from enrolments e join programmes p on p.id = e.programme_id join departments d on d.id = p.department_id where e.student_id = s.id and e.status <> 'transferred_out';
alter table students force row level security; alter table enrolments force row level security; alter table programmes force row level security; alter table departments force row level security;

-- 2. Progression and transfer
alter table progression_decisions add column advanced boolean not null default false;
alter table enrolments add column reason text;

-- 3. Notices and the academic calendar
alter table notices add column expires_on date;
create table calendar_events (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), title text not null, kind text not null check (kind in ('teaching','holiday','registration','exam','fees','event')),
  starts_on date not null, ends_on date not null, audience text not null default 'all' check (audience in ('all','students','staff')), created_by uuid references users(id), created_at timestamptz not null default now(),
  unique (id, tenant_id), check (ends_on >= starts_on));
create index calendar_events_when on calendar_events(tenant_id, starts_on);

-- 4. Teaching plan
create table teaching_plan_items (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), section_id uuid not null, week_no int not null check (week_no between 1 and 40), topic text not null, outcome text,
  covered_on date, created_at timestamptz not null default now(), unique (id, tenant_id), foreign key (section_id, tenant_id) references sections(id, tenant_id));
create index teaching_plan_section on teaching_plan_items(section_id, week_no);

-- 5. Exam applications
alter table terms add column exam_application_required boolean not null default false;
create table exam_applications (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, term_id uuid not null, courses text[] not null, fee_reference text,
  status text not null default 'submitted' check (status in ('submitted','approved','rejected')), decided_by uuid references users(id), decision_reason text, decided_at timestamptz, created_at timestamptz not null default now(),
  unique (id, tenant_id), unique (student_id, term_id), foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (term_id, tenant_id) references terms(id, tenant_id));

alter table exam_seats add column attendance text check (attendance in ('present','absent'));

-- 6. Historical marks: results earned before this system was used have no section or registration here.
alter table results alter column section_id drop not null, alter column registration_id drop not null;
alter table results add column source text not null default 'computed' check (source in ('computed','imported'));
alter table results add constraint results_origin check (source = 'imported' or (section_id is not null and registration_id is not null));
create unique index results_imported_once on results(student_id, course_id, term_id) where source = 'imported';
-- The same file cannot be imported twice.
alter table import_jobs add column file_sha text;
create unique index import_once on import_jobs(tenant_id, kind, file_sha) where status = 'committed' and file_sha is not null;
