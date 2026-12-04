-- =============================================================================
-- Foreman crew clock-in
-- =============================================================================
-- A foreman (or office staff) can clock several people in, move them to
-- another job or task, or clock them out, in one tap. Each person is handled
-- on their own: if one can't be clocked in (already on the clock somewhere
-- else, not active at this company…), the others still go through and the
-- foreman is told why.
--
-- Both functions run as the signed-in person (security invoker), so the
-- existing row-level security on time_entries and the time_entries_guard
-- approval rules apply exactly as they do for single punches. Field users
-- calling them are refused.

-- Who recorded the clock-out (the person themselves, their foreman, or the
-- office). Who recorded the clock-in is already in created_by.
alter table public.time_entries
  add column clock_out_by uuid references public.profiles (id);

comment on column public.time_entries.clock_out_by is
  'Who recorded the clock-out: the employee, a foreman clocking out the crew, or the office.';

-- Set clock_out_by from the signed-in user; nobody can fill it in by hand.
create function public.time_entries_stamp_clock_out()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- No signed-in user: the server (service role), migrations or seed data.
  if auth.uid() is null then
    return new;
  end if;
  if new.clock_out is null then
    new.clock_out_by := null;
  elsif tg_op = 'INSERT' or old.clock_out is null or new.clock_out <> old.clock_out then
    new.clock_out_by := auth.uid();
  else
    new.clock_out_by := old.clock_out_by;
  end if;
  return new;
end;
$$;

create trigger time_entries_stamp_clock_out
  before insert or update on public.time_entries
  for each row execute function public.time_entries_stamp_clock_out();

-- -----------------------------------------------------------------------------
-- Clock in (or switch) a crew
-- -----------------------------------------------------------------------------
-- p_switch: people already on the clock are clocked out at the same moment
-- and clocked in to the new job/task, so there is no gap. Without it, they
-- are reported as "already on the clock".
create function public.crew_clock_in(
  p_employment_ids uuid[],
  p_job_id uuid,
  p_cost_code_id uuid default null,
  p_latitude numeric default null,
  p_longitude numeric default null,
  p_accuracy_m numeric default null,
  p_switch boolean default false
)
returns table (employment_id uuid, ok boolean, message text)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_company uuid;
  v_now timestamptz := now();
  v_emp uuid;
begin
  select j.company_id into v_company from public.jobs j where j.id = p_job_id;
  if v_company is null then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if not public.can_supervise_company(v_company) then
    raise exception 'Only foremen and office staff can clock in a crew' using errcode = '42501';
  end if;

  foreach v_emp in array coalesce(p_employment_ids, '{}') loop
    employment_id := v_emp;
    begin
      if not exists (
        select 1 from public.employments e
        where e.id = v_emp and e.company_id = v_company and e.active
      ) then
        raise exception 'Not an active employee of this company';
      end if;

      if p_switch then
        update public.time_entries t
        set clock_out = v_now,
            status = 'submitted',
            clock_out_latitude = p_latitude,
            clock_out_longitude = p_longitude,
            clock_out_accuracy_m = p_accuracy_m
        where t.employment_id = v_emp and t.status = 'open';
      end if;

      insert into public.time_entries (
        company_id, employment_id, job_id, cost_code_id, clock_in,
        clock_in_latitude, clock_in_longitude, clock_in_accuracy_m
      ) values (
        v_company, v_emp, p_job_id, p_cost_code_id, v_now,
        p_latitude, p_longitude, p_accuracy_m
      );

      ok := true;
      message := null;
    exception when others then
      -- Only this person's changes are undone; the rest of the crew carries on.
      ok := false;
      message := sqlerrm;
    end;
    return next;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Clock out a crew
-- -----------------------------------------------------------------------------
-- Everyone gets the same unpaid break and (optional) note; the office can
-- correct one person's break when approving. Clocked-out time goes to the
-- office for approval, the same as a single clock-out.
create function public.crew_clock_out(
  p_employment_ids uuid[],
  p_break_minutes integer default 0,
  p_note text default null,
  p_latitude numeric default null,
  p_longitude numeric default null,
  p_accuracy_m numeric default null
)
returns table (employment_id uuid, ok boolean, message text)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := now();
  v_emp uuid;
  v_changed integer;
begin
  foreach v_emp in array coalesce(p_employment_ids, '{}') loop
    employment_id := v_emp;
    begin
      if not exists (
        select 1 from public.employments e
        where e.id = v_emp and public.can_supervise_company(e.company_id)
      ) then
        raise exception 'Only foremen and office staff can clock out a crew';
      end if;

      update public.time_entries t
      set clock_out = v_now,
          status = 'submitted',
          break_minutes = coalesce(p_break_minutes, 0),
          notes = nullif(concat_ws(' / ', t.notes, nullif(trim(p_note), '')), ''),
          clock_out_latitude = p_latitude,
          clock_out_longitude = p_longitude,
          clock_out_accuracy_m = p_accuracy_m
      where t.employment_id = v_emp and t.status = 'open';
      get diagnostics v_changed = row_count;
      if v_changed = 0 then
        raise exception 'Not on the clock';
      end if;

      ok := true;
      message := null;
    exception when others then
      ok := false;
      message := sqlerrm;
    end;
    return next;
  end loop;
end;
$$;

revoke all on function public.crew_clock_in(uuid[], uuid, uuid, numeric, numeric, numeric, boolean) from public, anon;
revoke all on function public.crew_clock_out(uuid[], integer, text, numeric, numeric, numeric) from public, anon;
grant execute on function public.crew_clock_in(uuid[], uuid, uuid, numeric, numeric, numeric, boolean) to authenticated;
grant execute on function public.crew_clock_out(uuid[], integer, text, numeric, numeric, numeric) to authenticated;
revoke all on function public.time_entries_stamp_clock_out() from public, anon;
