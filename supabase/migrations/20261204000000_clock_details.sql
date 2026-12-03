-- =============================================================================
-- Clock-in details: GPS accuracy and office review notes
-- =============================================================================
-- New columns only; existing row-level security on time_entries already
-- covers them (field users can set accuracy on their own punches; the
-- time_entries_guard trigger still controls approval).

-- How accurate the phone said its GPS fix was, in meters. Used to avoid
-- flagging a fuzzy fix at the edge of a job's geofence.
alter table public.time_entries
  add column clock_in_accuracy_m numeric(7, 1) check (clock_in_accuracy_m >= 0),
  add column clock_out_accuracy_m numeric(7, 1) check (clock_out_accuracy_m >= 0);

-- Why the office rejected (or changed) an entry. Shown to the employee.
alter table public.time_entries
  add column review_note text;

comment on column public.time_entries.review_note is
  'Note from the office when rejecting or correcting an entry; shown to the employee.';

-- QuickBooks Desktop payroll item names for exported time, exactly as they
-- appear in each company file (Lists → Payroll Item List).
alter table public.companies
  add column qb_regular_payroll_item text not null default 'Hourly Rate',
  add column qb_overtime_payroll_item text not null default 'Overtime Rate';

-- Only office staff can write the review note: an employee can't erase the
-- office's reason for sending time back. Same rules as before otherwise.
create or replace function public.time_entries_guard()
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
    -- Field users and foremen cannot fill in approval fields or the office's
    -- review note themselves.
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
      new.review_note := null;
      new.approved_by := null;
      new.approved_at := null;
      new.exported_at := null;
    else
      new.created_by := old.created_by;
      new.review_note := old.review_note;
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
