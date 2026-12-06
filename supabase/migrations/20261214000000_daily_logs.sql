-- =============================================================================
-- Daily logs
-- =============================================================================
-- One log per person per job per day, written on the phone. Any employee can
-- write their own; a foreman or superintendent writes one for the crew and
-- picks who was on it (daily_log_people). Weather comes from the National
-- Weather Service at the job's map location (packages/core/src/weather.ts).
--
-- A log starts as a draft (submitted_at null). To submit it needs, and the
-- database checks:
--   * notes,
--   * at least one photo,
--   * at least one person on it.
-- Delays, visitors, deliveries and safety incidents are optional.
--
-- Photos live in the private "daily-log-photos" bucket under
-- <company_id>/<log_id>/<file>.

create table public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null,
  log_date date not null,
  -- Who wrote it (their job at this company).
  author_employment_id uuid not null,
  created_by uuid references public.profiles (id) default auth.uid(),
  notes text not null default '',
  delays text,
  visitors text,
  deliveries text,
  safety_incidents text,
  -- National Weather Service snapshot (see WeatherSnapshot in packages/core),
  -- the one-line summary shown in lists, and why it's missing if it is.
  weather jsonb,
  weather_summary text,
  weather_error text,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id),
  unique (job_id, log_date, author_employment_id),
  foreign key (job_id, company_id) references public.jobs (id, company_id) on delete cascade,
  foreign key (author_employment_id, company_id) references public.employments (id, company_id),
  check (log_date <= current_date + 1)
);

create index daily_logs_job_date_idx on public.daily_logs (job_id, log_date desc);
create index daily_logs_company_date_idx on public.daily_logs (company_id, log_date desc);

comment on table public.daily_logs is
  'Daily log per person per job per day. Submitting needs notes, a photo and at least one person (checked by triggers).';

-- Who was on the crew that day.
create table public.daily_log_people (
  log_id uuid not null,
  company_id uuid not null references public.companies (id) on delete cascade,
  employment_id uuid not null,
  primary key (log_id, employment_id),
  foreign key (log_id, company_id) references public.daily_logs (id, company_id) on delete cascade,
  foreign key (employment_id, company_id) references public.employments (id, company_id)
);

create index daily_log_people_employment_idx on public.daily_log_people (employment_id);

create table public.daily_log_photos (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null,
  company_id uuid not null references public.companies (id) on delete cascade,
  -- Path inside the "daily-log-photos" bucket: <company_id>/<log_id>/<file>
  storage_path text not null unique,
  caption text,
  uploaded_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (log_id, company_id) references public.daily_logs (id, company_id) on delete cascade,
  check (storage_path like company_id::text || '/' || log_id::text || '/%')
);

create index daily_log_photos_log_idx on public.daily_log_photos (log_id, created_at);

create trigger set_updated_at before update on public.daily_logs
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Who may see and change a log
-- -----------------------------------------------------------------------------

-- The writer, or a foreman / office / admin at the company.
create function public.can_edit_daily_log(log uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.daily_logs l
    where l.id = log
      and (public.is_my_employment(l.author_employment_id) or public.can_supervise_company(l.company_id))
  );
$$;

-- Those who can edit it, plus anyone the log lists as on the crew.
create function public.can_see_daily_log(log uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.can_edit_daily_log(log)
      or exists (
        select 1 from public.daily_log_people p
        where p.log_id = log and public.is_my_employment(p.employment_id)
      );
$$;

revoke execute on function public.can_edit_daily_log(uuid), public.can_see_daily_log(uuid) from public, anon;
grant execute on function public.can_edit_daily_log(uuid), public.can_see_daily_log(uuid) to authenticated;

alter table public.daily_logs enable row level security;
alter table public.daily_log_people enable row level security;
alter table public.daily_log_photos enable row level security;

-- The writer and supervisors are checked on the row itself too, so the app can
-- read a new log back in the same step that writes it (can_see_daily_log
-- can't find a row that's still being inserted).
create policy "see own, listed or supervised logs" on public.daily_logs
  for select to authenticated
  using (
    public.is_my_employment(author_employment_id)
    or public.can_supervise_company(company_id)
    or public.can_see_daily_log(id)
  );
-- You write logs as yourself, at a company you work for.
create policy "write your own log" on public.daily_logs
  for insert to authenticated
  with check (public.is_my_employment(author_employment_id) and public.can_view_company(company_id));
create policy "writer or supervisors change a log" on public.daily_logs
  for update to authenticated
  using (public.is_my_employment(author_employment_id) or public.can_supervise_company(company_id))
  with check (public.is_my_employment(author_employment_id) or public.can_supervise_company(company_id));
-- A draft can be thrown away by its writer; the office can delete any log.
create policy "delete drafts or office" on public.daily_logs
  for delete to authenticated
  using ((submitted_at is null and public.is_my_employment(author_employment_id)) or public.can_manage_company(company_id));

create policy "see crew on visible logs" on public.daily_log_people
  for select to authenticated using (public.can_see_daily_log(log_id));
-- Foremen and up can list anyone at the company; everyone else only themselves.
create policy "add crew" on public.daily_log_people
  for insert to authenticated
  with check (
    public.can_edit_daily_log(log_id)
    and (public.can_supervise_company(company_id) or public.is_my_employment(employment_id))
  );
create policy "remove crew" on public.daily_log_people
  for delete to authenticated
  using (
    public.can_edit_daily_log(log_id)
    and (public.can_supervise_company(company_id) or public.is_my_employment(employment_id))
  );

create policy "see photos on visible logs" on public.daily_log_photos
  for select to authenticated using (public.can_see_daily_log(log_id));
create policy "add photos to logs you can edit" on public.daily_log_photos
  for insert to authenticated with check (public.can_edit_daily_log(log_id));
create policy "remove photos from logs you can edit" on public.daily_log_photos
  for delete to authenticated using (public.can_edit_daily_log(log_id));

-- -----------------------------------------------------------------------------
-- Required items
-- -----------------------------------------------------------------------------
create function public.daily_logs_check_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The writer never changes.
  new.author_employment_id := old.author_employment_id;
  -- Only the office can send a submitted log back to draft.
  if old.submitted_at is not null and new.submitted_at is null
     and not (auth.uid() is null or public.can_manage_company(old.company_id)) then
    new.submitted_at := old.submitted_at;
  end if;
  if new.submitted_at is null then
    return new;
  end if;
  -- Submitting sets the time here; nobody picks it.
  if old.submitted_at is null then
    new.submitted_at := now();
  else
    new.submitted_at := old.submitted_at;
  end if;
  if nullif(trim(new.notes), '') is null then
    raise exception 'Write some notes before submitting the daily log.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.daily_log_photos ph where ph.log_id = new.id) then
    raise exception 'Add at least one photo before submitting the daily log.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.daily_log_people pe where pe.log_id = new.id) then
    raise exception 'Pick who was on the crew before submitting the daily log.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger daily_logs_check_complete
  before update on public.daily_logs
  for each row execute function public.daily_logs_check_complete();

-- A log is written as a draft first (photos need the log to exist).
create function public.daily_logs_start_as_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.submitted_at := null;
  return new;
end;
$$;

create trigger daily_logs_start_as_draft
  before insert on public.daily_logs
  for each row execute function public.daily_logs_start_as_draft();

-- A submitted log keeps at least one photo and one person.
create function public.daily_log_keep_required()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  submitted boolean;
begin
  select l.submitted_at is not null into submitted from public.daily_logs l where l.id = old.log_id;
  if not coalesce(submitted, false) then
    return old;
  end if;
  if tg_table_name = 'daily_log_photos'
     and not exists (select 1 from public.daily_log_photos ph where ph.log_id = old.log_id and ph.id <> old.id) then
    raise exception 'A submitted daily log needs at least one photo. Add another before removing this one.' using errcode = '23514';
  end if;
  if tg_table_name = 'daily_log_people'
     and not exists (select 1 from public.daily_log_people pe where pe.log_id = old.log_id and pe.employment_id <> old.employment_id) then
    raise exception 'A submitted daily log needs at least one person on it.' using errcode = '23514';
  end if;
  return old;
end;
$$;

create trigger daily_log_photos_keep_required
  before delete on public.daily_log_photos
  for each row execute function public.daily_log_keep_required();
create trigger daily_log_people_keep_required
  before delete on public.daily_log_people
  for each row execute function public.daily_log_keep_required();

-- -----------------------------------------------------------------------------
-- Photo storage: private bucket, same rules as the photo rows, by folder
-- -----------------------------------------------------------------------------

-- The second folder of a stored file's path (the log id), or null.
create function public.storage_second_folder_id(object_name text)
returns uuid
language plpgsql immutable
set search_path = ''
as $$
declare
  folder text := split_part(object_name, '/', 2);
begin
  if folder ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return folder::uuid;
  end if;
  return null;
end;
$$;

-- 15 MB per photo is plenty for a phone camera picture.
insert into storage.buckets (id, name, public, file_size_limit)
values ('daily-log-photos', 'daily-log-photos', false, 15728640)
on conflict (id) do nothing;

create policy "see daily log photos" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'daily-log-photos'
    and public.can_see_daily_log(public.storage_second_folder_id(name))
    and exists (
      select 1 from public.daily_logs l
      where l.id = public.storage_second_folder_id(name) and l.company_id = public.storage_company_id(name)
    )
  );
create policy "upload daily log photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'daily-log-photos'
    and public.can_edit_daily_log(public.storage_second_folder_id(name))
    and exists (
      select 1 from public.daily_logs l
      where l.id = public.storage_second_folder_id(name) and l.company_id = public.storage_company_id(name)
    )
  );
create policy "remove daily log photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'daily-log-photos' and public.can_edit_daily_log(public.storage_second_folder_id(name)));
