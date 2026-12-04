-- =============================================================================
-- QuickBooks lists: employee roster and service items
-- =============================================================================
-- Imported from QuickBooks Desktop (IIF list export or Excel). Customers and
-- jobs go straight into the existing customers and jobs tables.
--
-- The roster is the list of employees as QuickBooks knows them. It does not
-- create GradeLine logins: the office links each roster name to a person's
-- login (employment), which sets the exact name used on payroll exports.
-- Only names, contact details and active/inactive are kept, never SSNs or pay.

create table public.qb_employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  qb_name text not null check (length(qb_name) between 1 and 200),
  first_name text,
  last_name text,
  email text,
  phone text,
  active boolean not null default true,
  employment_id uuid,
  imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, qb_name),
  unique (employment_id),
  foreign key (employment_id, company_id)
    references public.employments (id, company_id) on delete set null (employment_id)
);

comment on table public.qb_employees is
  'Employees as named in QuickBooks Desktop. Linked to a GradeLine employment for payroll export. No SSNs or pay rates.';

create table public.qb_service_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  active boolean not null default true,
  imported_at timestamptz not null default now(),
  unique (company_id, name)
);

comment on table public.qb_service_items is
  'Service items from QuickBooks Desktop, offered when matching cost codes for payroll export.';

create trigger set_updated_at before update on public.qb_employees
  for each row execute function public.set_updated_at();

alter table public.qb_employees enable row level security;
alter table public.qb_service_items enable row level security;

-- Office staff and admins only: this is payroll setup.
create policy "office manages QuickBooks employees" on public.qb_employees
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

create policy "office manages QuickBooks service items" on public.qb_service_items
  for all to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));

-- -----------------------------------------------------------------------------
-- Office staff can set an employee's QuickBooks name (payroll setup) without
-- being able to change anything else on the employment (role, pay type),
-- which stays with company admins.
-- -----------------------------------------------------------------------------
create function public.set_employee_qb_name(p_employment_id uuid, p_qb_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  emp_company uuid;
begin
  select company_id into emp_company from public.employments where id = p_employment_id;
  if emp_company is null or not public.can_manage_company(emp_company) then
    raise exception 'Only office staff can set QuickBooks names.' using errcode = '42501';
  end if;
  update public.employments
  set qb_employee_name = nullif(trim(p_qb_name), '')
  where id = p_employment_id;
end;
$$;

-- Links a roster name to a GradeLine person (or unlinks with null), and sets
-- the employment's QuickBooks name to match.
create function public.link_qb_employee(p_qb_employee_id uuid, p_employment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  roster public.qb_employees;
begin
  select * into roster from public.qb_employees where id = p_qb_employee_id;
  if roster.id is null or not public.can_manage_company(roster.company_id) then
    raise exception 'Only office staff can link QuickBooks employees.' using errcode = '42501';
  end if;

  if p_employment_id is null then
    update public.employments set qb_employee_name = null
    where id = roster.employment_id and qb_employee_name = roster.qb_name;
    update public.qb_employees set employment_id = null where id = roster.id;
    return;
  end if;

  if not exists (select 1 from public.employments where id = p_employment_id and company_id = roster.company_id) then
    raise exception 'That person does not work for this company.' using errcode = '42501';
  end if;

  -- One roster name per person: free up any earlier link.
  update public.qb_employees set employment_id = null
  where employment_id = p_employment_id and id <> roster.id;
  update public.qb_employees set employment_id = p_employment_id where id = roster.id;
  update public.employments set qb_employee_name = roster.qb_name where id = p_employment_id;
end;
$$;

revoke execute on function public.set_employee_qb_name(uuid, text) from public, anon;
revoke execute on function public.link_qb_employee(uuid, uuid) from public, anon;
grant execute on function public.set_employee_qb_name(uuid, text) to authenticated;
grant execute on function public.link_qb_employee(uuid, uuid) to authenticated;
