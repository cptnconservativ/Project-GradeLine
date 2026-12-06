-- =============================================================================
-- Location policy agreements
-- =============================================================================
-- Before clocking in for the first time, each person reads what GradeLine
-- records about their location (packages/core/src/location-policy.ts) and taps
-- "I understand" on the phone. One row per person per policy version; a new
-- version asks everyone again.
--
-- The record is proof for the company, so nobody can change or delete it
-- (not even the person or an admin), and the time is set by the database.
-- Agreements belong to the person, not a company (one person can work for
-- both), so the table carries organization_id rather than company_id.

create table public.location_policy_acknowledgments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  policy_version text not null check (length(trim(policy_version)) > 0),
  acknowledged_at timestamptz not null default now(),
  -- 'ios', 'android' or 'web': which kind of device they agreed on.
  platform text check (platform in ('ios', 'android', 'web')),
  unique (user_id, policy_version)
);

comment on table public.location_policy_acknowledgments is
  'Who agreed to which version of the location policy, and when. Never changed or deleted by users.';

-- The database sets the time and the organization; a user can't backdate.
create function public.location_policy_ack_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.acknowledged_at := now();
  end if;
  select p.organization_id into new.organization_id from public.profiles p where p.id = new.user_id;
  return new;
end;
$$;

create trigger location_policy_ack_defaults
  before insert on public.location_policy_acknowledgments
  for each row execute function public.location_policy_ack_defaults();

alter table public.location_policy_acknowledgments enable row level security;

-- You agree for yourself only.
create policy "people record their own agreement" on public.location_policy_acknowledgments
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- You see your own; office staff and admins see agreements of people who work
-- at their company; org admins see everyone in the organization.
create policy "own, or office of a company they work for" on public.location_policy_acknowledgments
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_org_admin(organization_id)
    or exists (
      select 1 from public.employments e
      where e.user_id = location_policy_acknowledgments.user_id
        and public.can_manage_company(e.company_id)
    )
  );

-- No update or delete policies: agreements are permanent.
revoke update, delete on public.location_policy_acknowledgments from authenticated;
