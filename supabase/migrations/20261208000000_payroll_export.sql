-- =============================================================================
-- Payroll export to QuickBooks Desktop
-- =============================================================================
-- Each export is one company's approved time for one workweek, turned into an
-- IIF file (QuickBooks Desktop timesheet import) plus a CSV backup. The files
-- are kept so they can be downloaded again. Exported time is locked; to change
-- it, the office undoes the export first.

create table public.payroll_exports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  week_start date not null,
  file_iif text not null,
  file_csv text not null,
  entry_count integer not null default 0 check (entry_count >= 0),
  regular_minutes integer not null default 0 check (regular_minutes >= 0),
  overtime_minutes integer not null default 0 check (overtime_minutes >= 0),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by uuid references public.profiles (id),
  unique (id, company_id)
);

create index payroll_exports_company_week on public.payroll_exports (company_id, week_start desc);

comment on table public.payroll_exports is
  'One payroll export (company + workweek). Files are kept for re-download. undone_at set when the office undid it.';

-- Which export each shift went out in, and the regular / overtime split that
-- was sent. The split is kept so a shift approved later in the same week gets
-- the right overtime without changing what QuickBooks already has.
alter table public.time_entries
  add column payroll_export_id uuid,
  add column exported_regular_minutes integer check (exported_regular_minutes >= 0),
  add column exported_overtime_minutes integer check (exported_overtime_minutes >= 0),
  add constraint time_entries_payroll_export_fk
    foreign key (payroll_export_id, company_id) references public.payroll_exports (id, company_id);

create index time_entries_payroll_export on public.time_entries (payroll_export_id);

alter table public.payroll_exports enable row level security;

create policy "office views payroll exports" on public.payroll_exports
  for select to authenticated using (public.can_manage_company(company_id));
create policy "office records payroll exports" on public.payroll_exports
  for insert to authenticated with check (public.can_manage_company(company_id));
create policy "office undoes payroll exports" on public.payroll_exports
  for update to authenticated
  using (public.can_manage_company(company_id)) with check (public.can_manage_company(company_id));
-- No delete policy: exports are a permanent record.

-- -----------------------------------------------------------------------------
-- Exported time is locked. Runs after time_entries_guard (triggers fire in
-- name order), so the guard's office-only rules apply first.
-- -----------------------------------------------------------------------------
create function public.time_entries_lock_exported()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ignored text[] := array[
    'status', 'payroll_export_id', 'exported_regular_minutes', 'exported_overtime_minutes',
    'exported_at', 'approved_by', 'approved_at', 'updated_at'
  ];
begin
  if tg_op = 'DELETE' then
    if old.status = 'exported' then
      raise exception 'This time was sent to payroll. Undo the export first.' using errcode = '42501';
    end if;
    return old;
  end if;

  -- Time only becomes "exported" through record_payroll_export().
  if new.status = 'exported' and new.payroll_export_id is null then
    raise exception 'Use the payroll export screen to export time.' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and old.status = 'exported' then
    -- Undo: back to approved, nothing else changed.
    if new.status = 'approved' and new.payroll_export_id is null
       and (to_jsonb(new) - ignored) = (to_jsonb(old) - ignored) then
      new.approved_by := old.approved_by;
      new.approved_at := old.approved_at;
      new.exported_at := null;
      new.exported_regular_minutes := null;
      new.exported_overtime_minutes := null;
      return new;
    end if;
    if new.status = 'exported' and new.payroll_export_id = old.payroll_export_id
       and (to_jsonb(new) - ignored) = (to_jsonb(old) - ignored) then
      return new;
    end if;
    raise exception 'This time was sent to payroll. Undo the export first.' using errcode = '42501';
  end if;

  if new.status <> 'exported' then
    new.payroll_export_id := null;
    new.exported_regular_minutes := null;
    new.exported_overtime_minutes := null;
  end if;
  return new;
end;
$$;

create trigger time_entries_lock_exported
  before insert or update or delete on public.time_entries
  for each row execute function public.time_entries_lock_exported();

-- -----------------------------------------------------------------------------
-- record_payroll_export: saves the files and marks the shifts exported, all or
-- nothing. p_lines is [{ "entry_id", "regular_minutes", "overtime_minutes" }].
-- Runs as the signed-in person (security invoker), so row-level security and
-- the time_entries triggers still apply.
-- -----------------------------------------------------------------------------
create function public.record_payroll_export(
  p_company_id uuid,
  p_week_start date,
  p_lines jsonb,
  p_iif text,
  p_csv text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  export_id uuid;
  line jsonb;
  changed integer;
  total_regular integer := 0;
  total_overtime integer := 0;
begin
  if not public.can_manage_company(p_company_id) then
    raise exception 'Only office staff can export payroll.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Nothing to export.';
  end if;

  insert into public.payroll_exports (company_id, week_start, file_iif, file_csv)
  values (p_company_id, p_week_start, p_iif, p_csv)
  returning id into export_id;

  for line in select * from jsonb_array_elements(p_lines) loop
    update public.time_entries
    set status = 'exported',
        payroll_export_id = export_id,
        exported_regular_minutes = (line ->> 'regular_minutes')::integer,
        exported_overtime_minutes = (line ->> 'overtime_minutes')::integer
    where id = (line ->> 'entry_id')::uuid
      and company_id = p_company_id
      and status = 'approved';
    get diagnostics changed = row_count;
    if changed <> 1 then
      raise exception 'A shift changed since this page loaded (it is no longer approved). Reload and try again.';
    end if;
    total_regular := total_regular + (line ->> 'regular_minutes')::integer;
    total_overtime := total_overtime + (line ->> 'overtime_minutes')::integer;
  end loop;

  update public.payroll_exports
  set entry_count = jsonb_array_length(p_lines),
      regular_minutes = total_regular,
      overtime_minutes = total_overtime
  where id = export_id;

  return export_id;
end;
$$;

-- undo_payroll_export: puts the shifts back to approved (so they can be fixed
-- and exported again) and marks the export as undone. Use it when the import
-- into QuickBooks failed or was reversed there.
create function public.undo_payroll_export(p_export_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  export_company uuid;
begin
  select company_id into export_company
  from public.payroll_exports
  where id = p_export_id and undone_at is null;
  if export_company is null or not public.can_manage_company(export_company) then
    raise exception 'Export not found, already undone, or not yours to undo.' using errcode = '42501';
  end if;

  update public.time_entries
  set status = 'approved', payroll_export_id = null
  where payroll_export_id = p_export_id;

  update public.payroll_exports
  set undone_at = now(), undone_by = auth.uid()
  where id = p_export_id;
end;
$$;

revoke execute on function public.record_payroll_export(uuid, date, jsonb, text, text) from public, anon;
revoke execute on function public.undo_payroll_export(uuid) from public, anon;
grant execute on function public.record_payroll_export(uuid, date, jsonb, text, text) to authenticated;
grant execute on function public.undo_payroll_export(uuid) to authenticated;
