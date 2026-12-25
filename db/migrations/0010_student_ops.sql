create table student_documents (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), student_id uuid not null, label text not null, file_id uuid,
  status text not null default 'uploaded' check (status in ('uploaded','verified','rejected')), note text, verified_by uuid references users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, tenant_id), foreign key (student_id, tenant_id) references students(id, tenant_id), foreign key (file_id, tenant_id) references files(id, tenant_id));
create table room_bookings (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id), room_id uuid not null, title text not null, on_date date not null, starts time not null, ends time not null,
  booked_by uuid references users(id), status text not null default 'booked' check (status in ('booked','cancelled')), created_at timestamptz not null default now(), check (ends > starts), unique (id, tenant_id),
  foreign key (room_id, tenant_id) references rooms(id, tenant_id),
  constraint room_bookings_no_overlap exclude using gist (room_id with =, tsrange((on_date + starts)::timestamp, (on_date + ends)::timestamp) with &&) where (status = 'booked'));
alter table tenants add column if not exists brand_color text check (brand_color is null or brand_color ~ '^#[0-9a-fA-F]{6}$'), add column if not exists logo_file_id uuid;
