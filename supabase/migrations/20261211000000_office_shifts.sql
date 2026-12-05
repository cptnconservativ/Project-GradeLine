-- =============================================================================
-- Shifts added by the office, and no overlapping shifts
-- =============================================================================
-- When someone forgot to clock in at all, the office adds the whole shift on
-- the web timesheet. Those shifts are marked so everyone can see the times
-- came from the office, not a phone punch. Only office staff and admins can
-- set the mark (field users and foremen can't pass their own time off as
-- office-entered, or hide that the office entered it).
--
-- A person can't have two shifts covering the same time, whoever enters them
-- (phone, foreman, office, late offline punch). Otherwise the same hours
-- would be paid twice.

alter table public.time_entries
  add column entered_by_office boolean not null default false;

comment on column public.time_entries.entered_by_office is
  'The office added this shift by hand (no phone punch). Only office staff and admins can set it.';

create function public.time_entries_office_entry_mark()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- No signed-in user: the server (service role), migrations or seed data.
  if auth.uid() is null or public.can_manage_company(new.company_id) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.entered_by_office := false;
  else
    new.entered_by_office := old.entered_by_office;
  end if;
  return new;
end;
$$;

create trigger time_entries_office_entry_mark
  before insert or update on public.time_entries
  for each row execute function public.time_entries_office_entry_mark();

-- -----------------------------------------------------------------------------
-- No overlapping shifts for the same person (across both companies). A shift
-- that is still open counts as running until it's clocked out. Back-to-back
-- shifts (switching jobs: one ends at 10:00, the next starts at 10:00) are fine.
-- -----------------------------------------------------------------------------
create function public.time_entries_no_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid;
  other record;
begin
  select user_id into person from public.employments where id = new.employment_id;

  select e.clock_in, e.clock_out, c.time_zone into other
  from public.time_entries e
  join public.employments m on m.id = e.employment_id
  join public.companies c on c.id = e.company_id
  where m.user_id = person
    and e.id <> new.id
    -- Two open shifts are the "one open shift per person" rule's job (it has
    -- its own message the phone and crew screens understand).
    and not (e.clock_out is null and new.clock_out is null)
    and tstzrange(e.clock_in, coalesce(e.clock_out, 'infinity'), '[)')
        && tstzrange(new.clock_in, coalesce(new.clock_out, 'infinity'), '[)')
  limit 1;

  if found then
    raise exception 'This overlaps another shift for the same person (% to %).',
      to_char(other.clock_in at time zone other.time_zone, 'Dy FMMM/FMDD FMHH12:MI AM'),
      coalesce(to_char(other.clock_out at time zone other.time_zone, 'FMHH12:MI AM'), 'still on the clock')
      using errcode = '23P01';
  end if;
  return new;
end;
$$;

create trigger time_entries_no_overlap
  before insert or update of clock_in, clock_out, employment_id on public.time_entries
  for each row execute function public.time_entries_no_overlap();
