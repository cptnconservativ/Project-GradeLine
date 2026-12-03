-- =============================================================================
-- Buildertrend imports, job schedules and job files (plans, permits, documents)
-- =============================================================================
--
--   import_batches         one uploaded export file (office/admin only)
--   imported_time_entries  Buildertrend time clock rows, kept SEPARATE from
--                          GradeLine's own time_entries so the two can be
--                          compared during the parallel run and used for job
--                          costing history, without ever being paid twice
--   name_mappings          remembers "this Buildertrend name = that GradeLine
--                          employee / job / cost code" between imports
--   schedule_items         job schedule (imported from Buildertrend or added here)
--   job_files              plans, permits, documents and photos on a job; the
--                          files themselves live in the private "job-files"
--                          storage bucket under <company_id>/<job_id>/…

-- -----------------------------------------------------------------------------
-- Import batches
-- -----------------------------------------------------------------------------

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('bt_time', 'bt_schedule')),
  file_name text not null,
  uploaded_by uuid references public.profiles (id) default auth.uid(),
  row_count integer not null default 0 check (row_count >= 0),
  -- Rows that couldn't be read: [{ "row": 12, "message": "No date" }, …]
  problems jsonb not null default '[]'::jsonb,
  -- Which spreadsheet column fed each field, so a re-import can reuse it.
  column_mapping jsonb not null default '{}'::jsonb,
  -- First and last work/schedule date in the file.
  period_start date,
  period_end date,
  created_at timestamptz not null default now(),
  unique (id, company_id),
  check (period_end is null or period_start is null or period_end >= period_start)
);

create index import_batches_company_idx on public.import_batches (company_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Imported Buildertrend time
-- -----------------------------------------------------------------------------

create table public.imported_time_entries (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  company_id uuid not null references public.companies (id) on delete cascade,
  source_row integer not null,
  -- Names exactly as in the export, plus what they were matched to (if anything).
  employee_name text not null,
  employment_id uuid,
  job_name text not null,
  job_id uuid,
  cost_code_name text,
  cost_code_id uuid,
  work_date date not null,
  clock_in timestamptz,
  clock_out timestamptz,
  break_minutes integer not null default 0 check (break_minutes >= 0),
  total_minutes integer not null check (total_minutes between 0 and 1440),
  regular_minutes integer check (regular_minutes >= 0),
  overtime_minutes integer check (overtime_minutes >= 0),
  notes text,
  approved boolean,
  created_at timestamptz not null default now(),
  foreign key (batch_id, company_id) references public.import_batches (id, company_id) on delete cascade,
  foreign key (employment_id, company_id) references public.employments (id, company_id),
  foreign key (job_id, company_id) references public.jobs (id, company_id),
  foreign key (cost_code_id, company_id) references public.cost_codes (id, company_id),
  check (clock_out is null or clock_in is null or clock_out > clock_in)
);

create index imported_time_batch_idx on public.imported_time_entries (batch_id);
create index imported_time_company_date_idx on public.imported_time_entries (company_id, work_date);
create index imported_time_job_idx on public.imported_time_entries (job_id);

-- -----------------------------------------------------------------------------
-- Remembered name matches
-- -----------------------------------------------------------------------------

create table public.name_mappings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('employee', 'job', 'cost_code')),
  -- The outside name after normalizing (lowercase, punctuation removed; see
  -- normalizeName in packages/core).
  source_key text not null,
  -- employments.id, jobs.id or cost_codes.id depending on kind. The app only
  -- uses a mapping when the target is still one of this company's records.
  target_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, kind, source_key)
);

-- -----------------------------------------------------------------------------
-- Job schedule
-- -----------------------------------------------------------------------------

create table public.schedule_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  -- Null only for imported items whose job hasn't been matched yet.
  job_id uuid,
  job_name text,
  title text not null,
  start_date date not null,
  end_date date not null,
  assigned_to text,
  percent_complete smallint check (percent_complete between 0 and 100),
  phase text,
  notes text,
  source text not null default 'gradeline' check (source in ('gradeline', 'buildertrend')),
  batch_id uuid,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (job_id is not null or job_name is not null),
  foreign key (job_id, company_id) references public.jobs (id, company_id),
  foreign key (batch_id, company_id) references public.import_batches (id, company_id) on delete cascade
);

create index schedule_items_job_idx on public.schedule_items (job_id, start_date);
create index schedule_items_company_dates_idx on public.schedule_items (company_id, start_date);

-- -----------------------------------------------------------------------------
-- Job files
-- -----------------------------------------------------------------------------

create table public.job_files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null,
  category text not null default 'document'
    check (category in ('plan', 'permit', 'document', 'contract', 'photo', 'other')),
  file_name text not null,
  -- Path inside the "job-files" bucket: <company_id>/<job_id>/<uuid>-<file name>
  storage_path text not null unique,
  size_bytes bigint check (size_bytes >= 0),
  content_type text,
  description text,
  uploaded_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete cascade,
  -- The file must live under this row's own company and job folder.
  check (storage_path like company_id::text || '/' || job_id::text || '/%')
);

create index job_files_job_idx on public.job_files (job_id, category, created_at desc);

-- -----------------------------------------------------------------------------
-- updated_at
-- -----------------------------------------------------------------------------

create trigger set_updated_at before update on public.name_mappings  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.schedule_items for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.job_files      for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Row-level security
-- -----------------------------------------------------------------------------

alter table public.import_batches        enable row level security;
alter table public.imported_time_entries enable row level security;
alter table public.name_mappings         enable row level security;
alter table public.schedule_items        enable row level security;
alter table public.job_files             enable row level security;

-- Imports contain everyone's hours: office staff and admins only.
create policy "office manages imports" on public.import_batches
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));
create policy "office manages imported time" on public.imported_time_entries
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));
create policy "office manages name mappings" on public.name_mappings
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

-- Schedules: everyone at the company can see them; foremen/superintendents and
-- the office can add and change items; the office deletes.
create policy "employees view schedule" on public.schedule_items
  for select to authenticated using (public.can_view_company(company_id));
create policy "supervisors add schedule items" on public.schedule_items
  for insert to authenticated with check (public.can_supervise_company(company_id));
create policy "supervisors edit schedule items" on public.schedule_items
  for update to authenticated
  using (public.can_supervise_company(company_id)) with check (public.can_supervise_company(company_id));
create policy "office deletes schedule items" on public.schedule_items
  for delete to authenticated using (public.can_manage_company(company_id));

-- Job files: everyone at the company can see them (crews need the plans);
-- foremen and the office upload; the office edits and deletes.
create policy "employees view job files" on public.job_files
  for select to authenticated using (public.can_view_company(company_id));
create policy "supervisors upload job files" on public.job_files
  for insert to authenticated with check (public.can_supervise_company(company_id));
create policy "office edits job files" on public.job_files
  for update to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));
create policy "office deletes job files" on public.job_files
  for delete to authenticated using (public.can_manage_company(company_id));

-- -----------------------------------------------------------------------------
-- File storage: private bucket, same rules as job_files, by folder
-- -----------------------------------------------------------------------------

-- The first folder of a stored file's path is its company id. Returns null
-- (no access) for anything that isn't a valid company folder.
create function public.storage_company_id(object_name text)
returns uuid
language plpgsql immutable
set search_path = ''
as $$
declare
  first_folder text := split_part(object_name, '/', 1);
begin
  if first_folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return first_folder::uuid;
  end if;
  return null;
end;
$$;

-- 100 MB per file: large plan sets fit. The project's global storage limit
-- (supabase/config.jsonc locally; dashboard in the cloud) must be at least this.
insert into storage.buckets (id, name, public, file_size_limit)
values ('job-files', 'job-files', false, 104857600)
on conflict (id) do nothing;

create policy "employees read job files" on storage.objects
  for select to authenticated
  using (bucket_id = 'job-files' and public.can_view_company(public.storage_company_id(name)));
create policy "supervisors upload job files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'job-files' and public.can_supervise_company(public.storage_company_id(name)));
create policy "office deletes job files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'job-files' and public.can_manage_company(public.storage_company_id(name)));
