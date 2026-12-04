-- =============================================================================
-- Job scheduling: critical path, Gantt, calendar, crashing, PERT, rain days
-- =============================================================================
-- The schedule math (critical path, crashing, PERT) lives in packages/core;
-- the database stores the inputs:
--   schedule_items        activities: duration, "not before" date, progress,
--                         actual dates, PERT range, saved baseline
--   schedule_links        which activity waits for which (FS/SS/FF/SF + lag)
--   schedule_item_crash   shortest duration and cost per day saved (office only:
--                         it's cost information)
--   company_holidays      days nobody works
--   job_lost_days         rain / weather days lost on a job; the schedule
--                         pushes out automatically
-- Work days: companies default to Monday–Friday; a job can override it.

-- Work days are a bit mask: bit 0 = Sunday … bit 6 = Saturday. 62 = Mon–Fri.
alter table public.companies
  add column work_days smallint not null default 62 check (work_days between 1 and 127);

alter table public.jobs
  add column work_days smallint check (work_days between 1 and 127),
  add column schedule_start date,
  add column finish_by date,
  add column baseline_saved_at timestamptz;

comment on column public.jobs.work_days is 'Work days for this job''s schedule (bit mask, 62 = Mon–Fri). Null = the company''s.';
comment on column public.jobs.finish_by is 'Required (contract) finish date. Float is measured against it.';

-- -----------------------------------------------------------------------------
-- Activities
-- -----------------------------------------------------------------------------
-- start_date is now the "not before" date (null = as soon as its
-- predecessors allow). end_date is only used when there's no duration
-- (imported Buildertrend items): the duration is then worked out from the dates.
alter table public.schedule_items
  alter column start_date drop not null,
  alter column end_date drop not null,
  add column duration_days integer check (duration_days between 0 and 3650),
  add column optimistic_days integer check (optimistic_days between 0 and 3650),
  add column pessimistic_days integer check (pessimistic_days between 0 and 3650),
  add column actual_start date,
  add column actual_finish date,
  add column baseline_start date,
  add column baseline_finish date,
  add column sort_order integer not null default 0,
  add constraint schedule_items_pert_range check (optimistic_days is null or pessimistic_days is null or optimistic_days <= pessimistic_days),
  add constraint schedule_items_actual_order check (actual_finish is null or actual_start is null or actual_finish >= actual_start),
  add constraint schedule_items_finish_needs_start check (actual_finish is null or actual_start is not null),
  add constraint schedule_items_id_company_job_key unique (id, company_id, job_id),
  add constraint schedule_items_id_company_key unique (id, company_id);

create index schedule_items_job_order_idx on public.schedule_items (job_id, sort_order);

-- -----------------------------------------------------------------------------
-- Links between activities (same job only)
-- -----------------------------------------------------------------------------
create table public.schedule_links (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null,
  predecessor_id uuid not null,
  successor_id uuid not null,
  link_type text not null default 'FS' check (link_type in ('FS', 'SS', 'FF', 'SF')),
  lag_days integer not null default 0 check (lag_days between -365 and 365),
  created_at timestamptz not null default now(),
  unique (predecessor_id, successor_id),
  check (predecessor_id <> successor_id),
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete cascade,
  foreign key (predecessor_id, company_id, job_id)
    references public.schedule_items (id, company_id, job_id) on delete cascade,
  foreign key (successor_id, company_id, job_id)
    references public.schedule_items (id, company_id, job_id) on delete cascade
);

create index schedule_links_job_idx on public.schedule_links (job_id);
create index schedule_links_successor_idx on public.schedule_links (successor_id);

-- -----------------------------------------------------------------------------
-- Crash data (office only)
-- -----------------------------------------------------------------------------
create table public.schedule_item_crash (
  item_id uuid primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  crash_days integer not null check (crash_days between 0 and 3650),
  crash_cost_per_day numeric(12, 2) not null check (crash_cost_per_day >= 0),
  updated_at timestamptz not null default now(),
  foreign key (item_id, company_id) references public.schedule_items (id, company_id) on delete cascade
);

create trigger set_updated_at before update on public.schedule_item_crash
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Holidays and lost days
-- -----------------------------------------------------------------------------
create table public.company_holidays (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  day date not null,
  name text not null,
  unique (company_id, day)
);

create table public.job_lost_days (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null,
  day date not null,
  reason text not null default 'Weather',
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (job_id, day),
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete cascade
);

create index job_lost_days_job_idx on public.job_lost_days (job_id, day);

-- -----------------------------------------------------------------------------
-- Row-level security
-- -----------------------------------------------------------------------------
alter table public.schedule_links      enable row level security;
alter table public.schedule_item_crash enable row level security;
alter table public.company_holidays    enable row level security;
alter table public.job_lost_days       enable row level security;

-- Links follow the activities: everyone at the company sees them; foremen
-- and office build the schedule.
create policy "employees view schedule links" on public.schedule_links
  for select to authenticated using (public.can_view_company(company_id));
create policy "supervisors add schedule links" on public.schedule_links
  for insert to authenticated with check (public.can_supervise_company(company_id));
create policy "supervisors edit schedule links" on public.schedule_links
  for update to authenticated
  using (public.can_supervise_company(company_id)) with check (public.can_supervise_company(company_id));
create policy "supervisors remove schedule links" on public.schedule_links
  for delete to authenticated using (public.can_supervise_company(company_id));

-- Crash costs: office and admins only.
create policy "office manages crash data" on public.schedule_item_crash
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

create policy "employees view holidays" on public.company_holidays
  for select to authenticated using (public.can_view_company(company_id));
create policy "office manages holidays" on public.company_holidays
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

-- Rain days: foremen log them from the field; office can too.
create policy "employees view lost days" on public.job_lost_days
  for select to authenticated using (public.can_view_company(company_id));
create policy "supervisors log lost days" on public.job_lost_days
  for insert to authenticated with check (public.can_supervise_company(company_id));
create policy "supervisors remove lost days" on public.job_lost_days
  for delete to authenticated using (public.can_supervise_company(company_id));
