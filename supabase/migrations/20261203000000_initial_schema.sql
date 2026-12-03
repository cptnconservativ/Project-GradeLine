-- =============================================================================
-- GradeLine initial schema (Phase 1 foundation)
--
-- Structure:
--   organization (the ownership group)
--     └─ companies (Professional Excavating, Boom Construction, …)
--          ├─ employments (person ↔ company, with a role)
--          ├─ crews, customers, jobs, cost_codes, equipment
--          └─ time_entries (+ time_entry_events audit trail)
--   profiles: one per person (one login), linked to Supabase auth.users
--
-- Security: every table has row-level security (RLS). People only see the
-- companies they work for; org admins (owners) see everything in their
-- organization. See supabase/tests/rls.test.sql for the rules, proven by tests.
--
-- Rule for future changes: never edit this file after it has been applied to
-- the production database. Add a new migration instead.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------

create type public.company_role as enum ('admin', 'office', 'foreman', 'field');
create type public.pay_type as enum ('hourly', 'salary');
create type public.job_status as enum ('bidding', 'scheduled', 'active', 'on_hold', 'complete', 'closed');
create type public.time_entry_status as enum ('open', 'submitted', 'approved', 'rejected', 'exported');

-- -----------------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- -----------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Organizations and companies
-- -----------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- How weekly overtime is counted for someone employed by more than one
  -- company. Confirm with the CPA (see docs/internal-rollout.md §2.2).
  overtime_mode text not null default 'per_employer'
    check (overtime_mode in ('per_employer', 'combined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  name text not null,
  short_name text not null,
  color text not null default '#475569' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  -- East South Dakota is America/Chicago; west river is America/Denver.
  time_zone text not null default 'America/Chicago',
  -- 0 = Sunday … 6 = Saturday. Must match the QuickBooks payroll workweek.
  workweek_starts_on smallint not null default 0 check (workweek_starts_on between 0 and 6),
  -- Company name exactly as in QuickBooks (used by payroll exports).
  qb_company_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, short_name)
);

create index companies_organization_id_idx on public.companies (organization_id);

-- -----------------------------------------------------------------------------
-- People
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  organization_id uuid references public.organizations (id) on delete restrict,
  full_name text not null,
  email text,
  phone text,
  -- Owners/group admins: see and manage every company in the organization.
  is_org_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_organization_id_idx on public.profiles (organization_id);

create table public.crews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, name),
  unique (id, company_id)
);

-- A person's job at one company. Someone who works for both PEI and Boom has
-- two employments. Pay rates are deliberately NOT stored yet (QuickBooks
-- Payroll holds them); they arrive with job costing in Phase 2, in a separate
-- table only office staff can read.
create table public.employments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.company_role not null default 'field',
  pay_type public.pay_type not null default 'hourly',
  labor_class text,
  crew_id uuid,
  -- Employee name exactly as in QuickBooks (used by payroll exports).
  qb_employee_name text,
  active boolean not null default true,
  hired_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, user_id),
  unique (id, company_id),
  foreign key (crew_id, company_id) references public.crews (id, company_id)
);

create index employments_user_id_idx on public.employments (user_id);

-- -----------------------------------------------------------------------------
-- Customers, jobs, cost codes, equipment
-- -----------------------------------------------------------------------------

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  -- Customer name exactly as in QuickBooks.
  qb_name text,
  email text,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, name),
  unique (id, company_id)
);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  customer_id uuid,
  number text,
  name text not null,
  status public.job_status not null default 'active',
  -- Template the job was created from, e.g. house_dig, utility_install,
  -- commercial_site, sf_home, commercial_building.
  job_type text,
  address text,
  latitude numeric(9, 6) check (latitude between -90 and 90),
  longitude numeric(9, 6) check (longitude between -180 and 180),
  geofence_radius_m integer not null default 150 check (geofence_radius_m between 25 and 5000),
  -- Full QuickBooks Customer:Job name, used by payroll exports.
  qb_customer_job text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, number),
  unique (id, company_id),
  foreign key (customer_id, company_id) references public.customers (id, company_id)
);

create index jobs_company_status_idx on public.jobs (company_id, status);

create table public.cost_codes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  code text not null,
  name text not null,
  -- QuickBooks service item this cost code maps to.
  qb_service_item text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id)
);

create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  unit_number text not null,
  name text not null,
  equipment_type text,
  meter_type text not null default 'hours' check (meter_type in ('hours', 'miles', 'none')),
  owned boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, unit_number),
  unique (id, company_id)
);

-- -----------------------------------------------------------------------------
-- Time entries
-- -----------------------------------------------------------------------------

-- The composite foreign keys (x_id, company_id) guarantee a time entry's
-- employment, job, cost code and equipment all belong to the same company, so
-- PEI time can never land on a Boom job (PEI work for Boom goes on a PEI job
-- whose customer is Boom).
create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  employment_id uuid not null,
  job_id uuid not null,
  cost_code_id uuid,
  equipment_id uuid,
  clock_in timestamptz not null,
  clock_out timestamptz,
  break_minutes integer not null default 0 check (break_minutes >= 0),
  clock_in_latitude numeric(9, 6),
  clock_in_longitude numeric(9, 6),
  clock_out_latitude numeric(9, 6),
  clock_out_longitude numeric(9, 6),
  status public.time_entry_status not null default 'open',
  notes text,
  -- Generated on the phone so an entry made offline is never saved twice.
  client_id uuid unique,
  created_by uuid references public.profiles (id),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  exported_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (employment_id, company_id) references public.employments (id, company_id),
  foreign key (job_id, company_id) references public.jobs (id, company_id),
  foreign key (cost_code_id, company_id) references public.cost_codes (id, company_id),
  foreign key (equipment_id, company_id) references public.equipment (id, company_id),
  check (clock_out is null or clock_out > clock_in),
  -- Only an open (clocked-in) entry may be missing its clock-out.
  check ((status = 'open') = (clock_out is null)),
  check (clock_out is null or break_minutes <= extract(epoch from (clock_out - clock_in)) / 60)
);

-- One open shift at a time per employment.
create unique index time_entries_one_open_per_employment
  on public.time_entries (employment_id) where status = 'open';
create index time_entries_company_clock_in_idx on public.time_entries (company_id, clock_in);
create index time_entries_employment_clock_in_idx on public.time_entries (employment_id, clock_in);
create index time_entries_job_idx on public.time_entries (job_id);

-- Audit trail: every change to a time entry, who made it and when.
create table public.time_entry_events (
  id bigint generated always as identity primary key,
  time_entry_id uuid not null,
  company_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  changed_by uuid,
  changed_at timestamptz not null default now(),
  old_values jsonb,
  new_values jsonb
);

create index time_entry_events_entry_idx on public.time_entry_events (time_entry_id, changed_at);

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------

create trigger set_updated_at before update on public.organizations for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.companies     for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.profiles      for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.crews         for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.employments   for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.customers     for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.jobs          for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.cost_codes    for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.equipment     for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.time_entries  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Permission helpers (used by the RLS policies below)
--
-- SECURITY DEFINER lets these read the permission tables without being
-- blocked by RLS themselves. search_path = '' prevents search-path tricks.
-- -----------------------------------------------------------------------------

create function public.my_organization_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select p.organization_id from public.profiles p where p.id = auth.uid();
$$;

create function public.is_org_admin(org uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.organization_id = org and p.is_org_admin
  );
$$;

-- The caller's active role in a company, or null if they don't work there.
create function public.my_company_role(company uuid)
returns public.company_role
language sql stable security definer
set search_path = ''
as $$
  select e.role from public.employments e
  where e.company_id = company and e.user_id = auth.uid() and e.active;
$$;

create function public.is_company_org_admin(company uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.companies c
    join public.profiles p on p.organization_id = c.organization_id
    where c.id = company and p.id = auth.uid() and p.is_org_admin
  );
$$;

-- Can see the company's jobs, cost codes, equipment, etc.
create function public.can_view_company(company uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_company_org_admin(company) or public.my_company_role(company) is not null;
$$;

-- Foremen and up: can see and edit crew time (but not approve it).
create function public.can_supervise_company(company uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_company_org_admin(company)
      or coalesce(public.my_company_role(company) in ('admin', 'office', 'foreman'), false);
$$;

-- Office and admin: can manage jobs and lists and approve time.
create function public.can_manage_company(company uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_company_org_admin(company)
      or coalesce(public.my_company_role(company) in ('admin', 'office'), false);
$$;

-- Company admin: can manage who works there and their roles.
create function public.can_admin_company(company uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_company_org_admin(company)
      or coalesce(public.my_company_role(company) = 'admin', false);
$$;

create function public.is_my_employment(employment uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employments e
    where e.id = employment and e.user_id = auth.uid() and e.active
  );
$$;

-- -----------------------------------------------------------------------------
-- Time entry rules (approval) and audit trail
-- -----------------------------------------------------------------------------

create function public.time_entries_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  is_manager boolean;
begin
  -- No signed-in user: the server (service role), migrations or seed data.
  if auth.uid() is null then
    return new;
  end if;

  is_manager := public.can_manage_company(new.company_id);

  if tg_op = 'UPDATE' and not is_manager then
    if old.status in ('approved', 'exported') then
      raise exception 'Approved time can only be changed by office staff'
        using errcode = '42501';
    end if;
    if new.company_id <> old.company_id or new.employment_id <> old.employment_id then
      raise exception 'Only office staff can move time to another person or company'
        using errcode = '42501';
    end if;
  end if;

  if new.status in ('approved', 'exported') and not is_manager then
    raise exception 'Only office staff can approve or export time'
      using errcode = '42501';
  end if;

  if not is_manager then
    -- Field users and foremen cannot fill in approval fields themselves.
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
      new.approved_by := null;
      new.approved_at := null;
      new.exported_at := null;
    else
      new.created_by := old.created_by;
      new.approved_by := old.approved_by;
      new.approved_at := old.approved_at;
      new.exported_at := old.exported_at;
    end if;
  elsif tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
  end if;

  -- Record who approved, and when.
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    new.approved_by := auth.uid();
    new.approved_at := now();
  elsif new.status not in ('approved', 'exported') then
    new.approved_by := null;
    new.approved_at := null;
  end if;

  if new.status = 'exported' and (tg_op = 'INSERT' or old.status <> 'exported') then
    new.exported_at := now();
  end if;

  return new;
end;
$$;

create trigger time_entries_guard
  before insert or update on public.time_entries
  for each row execute function public.time_entries_guard();

-- A person can only be on the clock once, even if they work for both companies.
create function public.time_entries_one_open_per_person()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'open' and exists (
    select 1
    from public.time_entries t
    join public.employments other on other.id = t.employment_id
    join public.employments this on this.id = new.employment_id
    where t.status = 'open'
      and t.id <> new.id
      and other.user_id = this.user_id
  ) then
    raise exception 'This person is already clocked in. Clock out first.'
      using errcode = '23505';
  end if;
  return new;
end;
$$;

create trigger time_entries_one_open_per_person
  before insert or update on public.time_entries
  for each row execute function public.time_entries_one_open_per_person();

create function public.time_entries_audit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.time_entry_events (time_entry_id, company_id, action, changed_by, old_values, new_values)
  values (
    coalesce(new.id, old.id),
    coalesce(new.company_id, old.company_id),
    lower(tg_op),
    auth.uid(),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger time_entries_audit
  after insert or update or delete on public.time_entries
  for each row execute function public.time_entries_audit();

-- -----------------------------------------------------------------------------
-- Row-level security
-- -----------------------------------------------------------------------------

alter table public.organizations     enable row level security;
alter table public.companies         enable row level security;
alter table public.profiles          enable row level security;
alter table public.crews             enable row level security;
alter table public.employments       enable row level security;
alter table public.customers         enable row level security;
alter table public.jobs              enable row level security;
alter table public.cost_codes        enable row level security;
alter table public.equipment         enable row level security;
alter table public.time_entries      enable row level security;
alter table public.time_entry_events enable row level security;

-- Organizations
create policy "members can view their organization" on public.organizations
  for select to authenticated using (id = (select public.my_organization_id()));
create policy "org admins can update their organization" on public.organizations
  for update to authenticated using (public.is_org_admin(id)) with check (public.is_org_admin(id));

-- Companies
create policy "employees can view their companies" on public.companies
  for select to authenticated using (public.can_view_company(id));
create policy "org admins can add companies" on public.companies
  for insert to authenticated with check (public.is_org_admin(organization_id));
create policy "org admins can update companies" on public.companies
  for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

-- Profiles: everyone in the organization can see names (crew lists); people
-- can edit their own name and phone. Org admins can edit anyone's.
create policy "members can view profiles in their organization" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or organization_id = (select public.my_organization_id()));
create policy "people can update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or public.is_org_admin(organization_id))
  with check (id = (select auth.uid()) or public.is_org_admin(organization_id));

-- Employments: your own, plus foremen and up see their company's.
create policy "view own or supervised employments" on public.employments
  for select to authenticated
  using (user_id = (select auth.uid()) or public.can_supervise_company(company_id));
create policy "company admins add employments" on public.employments
  for insert to authenticated with check (public.can_admin_company(company_id));
create policy "company admins update employments" on public.employments
  for update to authenticated
  using (public.can_admin_company(company_id)) with check (public.can_admin_company(company_id));
create policy "company admins delete employments" on public.employments
  for delete to authenticated using (public.can_admin_company(company_id));

-- Company lists: everyone in the company can view; office and admin manage.
create policy "employees view crews" on public.crews
  for select to authenticated using (public.can_view_company(company_id));
create policy "office manages crews" on public.crews
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

create policy "employees view customers" on public.customers
  for select to authenticated using (public.can_view_company(company_id));
create policy "office manages customers" on public.customers
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

create policy "employees view jobs" on public.jobs
  for select to authenticated using (public.can_view_company(company_id));
create policy "office manages jobs" on public.jobs
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

create policy "employees view cost codes" on public.cost_codes
  for select to authenticated using (public.can_view_company(company_id));
create policy "office manages cost codes" on public.cost_codes
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

create policy "employees view equipment" on public.equipment
  for select to authenticated using (public.can_view_company(company_id));
create policy "office manages equipment" on public.equipment
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

-- Time entries: your own, plus foremen and up for their company. Approval
-- rules are enforced by the time_entries_guard trigger.
create policy "view own or supervised time" on public.time_entries
  for select to authenticated
  using (public.is_my_employment(employment_id) or public.can_supervise_company(company_id));
create policy "clock in self, or crew as foreman" on public.time_entries
  for insert to authenticated
  with check (public.is_my_employment(employment_id) or public.can_supervise_company(company_id));
create policy "edit own unapproved time, or crew time as foreman" on public.time_entries
  for update to authenticated
  using (
    public.can_supervise_company(company_id)
    or (public.is_my_employment(employment_id) and status in ('open', 'submitted', 'rejected'))
  )
  with check (public.is_my_employment(employment_id) or public.can_supervise_company(company_id));
create policy "office deletes unexported time" on public.time_entries
  for delete to authenticated
  using (public.can_manage_company(company_id) and status <> 'exported');

-- Audit trail: read-only; written only by the trigger.
create policy "view history of visible time" on public.time_entry_events
  for select to authenticated
  using (
    public.can_supervise_company(company_id)
    or exists (
      select 1 from public.time_entries t
      where t.id = time_entry_id and public.is_my_employment(t.employment_id)
    )
  );

-- -----------------------------------------------------------------------------
-- Table privileges
-- -----------------------------------------------------------------------------

-- Signed-out visitors get nothing.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;

-- People may only change their own name and phone, not their organization or
-- admin flag (org admins change those through the server).
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- The audit trail cannot be edited by anyone through the API.
revoke insert, update, delete on public.time_entry_events from authenticated;
