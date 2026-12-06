-- =============================================================================
-- Daily logs. Demo people from supabase/seed.sql:
--   aa…02 Pat, PEI office              aa…03 Luis, PEI foreman (e…03)
--   aa…04 Sam, PEI operator (e…04)     aa…09 Drew, PEI laborer (e…09)
--   aa…05 Bailey, Boom admin           aa…07 Casey, Boom carpenter (e…07)
-- Jobs: f…01 P-2601 (PEI), f…05 (Boom).
-- =============================================================================

-- An employee writes their own log ------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- Sam
insert into public.daily_logs (id, company_id, job_id, log_date, author_employment_id, notes, submitted_at)
values ('d1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000001', '2026-11-30', 'e0000000-0000-4000-8000-000000000004', '', now());
select tests.assert_equal(
  (select submitted_at is null from public.daily_logs where id = 'd1000000-0000-4000-8000-000000000001'), true,
  'a new log always starts as a draft');

-- The phone writes a log and reads its id back in one step (insert ... returning).
select tests.login_as('aa000000-0000-4000-8000-000000000009'); -- Drew
create temp table new_log on commit drop as
with made as (
  insert into public.daily_logs (company_id, job_id, log_date, author_employment_id)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', '2026-11-29',
          'e0000000-0000-4000-8000-000000000009')
  returning id
)
select id from made;
select tests.assert_equal((select count(*) from new_log)::int, 1, 'the writer gets the new log back as it is written');
delete from public.daily_logs where id = (select id from new_log);
select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- Sam
insert into public.daily_log_people (log_id, company_id, employment_id)
values ('d1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004');
select tests.assert_refused($$
  insert into public.daily_log_people (log_id, company_id, employment_id)
  values ('d1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000009') $$,
  'an employee can only put themselves on their log');
select tests.assert_refused($$
  insert into public.daily_logs (company_id, job_id, log_date, author_employment_id, notes)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', '2026-11-30',
          'e0000000-0000-4000-8000-000000000009', 'pretending to be Drew') $$,
  'an employee cannot write a log as someone else');

-- Required items: notes, then a photo
select tests.assert_refused($$
  update public.daily_logs set submitted_at = now() where id = 'd1000000-0000-4000-8000-000000000001' $$,
  'cannot submit without notes');
update public.daily_logs set notes = 'Laid 120 ft of 8" sewer.' where id = 'd1000000-0000-4000-8000-000000000001';
select tests.assert_refused($$
  update public.daily_logs set submitted_at = now() where id = 'd1000000-0000-4000-8000-000000000001' $$,
  'cannot submit without a photo');
insert into public.daily_log_photos (log_id, company_id, storage_path)
values ('d1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
        'c0000000-0000-4000-8000-000000000001/d1000000-0000-4000-8000-000000000001/one.jpg');
select tests.assert_refused($$
  insert into public.daily_log_photos (log_id, company_id, storage_path)
  values ('d1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
          'c0000000-0000-4000-8000-000000000002/elsewhere/two.jpg') $$,
  'a photo must be stored in its own log''s folder');
update public.daily_logs set submitted_at = '2020-01-01Z' where id = 'd1000000-0000-4000-8000-000000000001';
reset role;
select tests.assert_equal(
  (select submitted_at > '2025-01-01Z' from public.daily_logs where id = 'd1000000-0000-4000-8000-000000000001'), true,
  'with notes, a photo and a person it submits (the database sets the time)');

select tests.login_as('aa000000-0000-4000-8000-000000000004');
select tests.assert_refused($$
  delete from public.daily_log_photos where log_id = 'd1000000-0000-4000-8000-000000000001' $$,
  'the only photo of a submitted log cannot be removed');
select tests.assert_refused($$
  update public.daily_logs set notes = '  ' where id = 'd1000000-0000-4000-8000-000000000001' $$,
  'a submitted log cannot lose its notes');
update public.daily_logs set submitted_at = null where id = 'd1000000-0000-4000-8000-000000000001';
select tests.assert_no_rows_changed($$
  delete from public.daily_logs where id = 'd1000000-0000-4000-8000-000000000001' $$,
  'the writer cannot delete a submitted log');
reset role;
select tests.assert_equal(
  (select submitted_at is not null from public.daily_logs where id = 'd1000000-0000-4000-8000-000000000001'), true,
  'the writer cannot turn a submitted log back into a draft');

-- The foreman writes one for the crew -------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- Luis
insert into public.daily_logs (id, company_id, job_id, log_date, author_employment_id, notes, delays, safety_incidents, weather_summary)
values ('d1000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001',
        'f0000000-0000-4000-8000-000000000001', '2026-11-30', 'e0000000-0000-4000-8000-000000000003',
        'Crew set MH 5.', 'Waited 1 hr on pipe delivery', null, 'Clear, 34°F.');
insert into public.daily_log_people (log_id, company_id, employment_id) values
  ('d1000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003'),
  ('d1000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000009'),
  ('d1000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004');
select tests.assert_equal(
  (select count(*) from public.daily_log_people where log_id = 'd1000000-0000-4000-8000-000000000002'), 3::bigint,
  'the foreman picks who was on the crew');
select tests.assert_refused($$
  insert into public.daily_log_people (log_id, company_id, employment_id)
  values ('d1000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000007') $$,
  'a Boom carpenter cannot be put on a PEI log');
select tests.assert_equal((select count(*) from public.daily_logs where id::text like 'd1000000-%'), 2::bigint, 'the foreman sees his company''s logs');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000009'); -- Drew
select tests.assert_equal(
  (select string_agg(id::text, ',') from public.daily_logs where id::text like 'd1000000-%'), 'd1000000-0000-4000-8000-000000000002',
  'a crew member sees the log they are on, not other people''s');
select tests.assert_no_rows_changed($$
  update public.daily_logs set notes = 'changed by Drew' where id = 'd1000000-0000-4000-8000-000000000002' $$,
  'a crew member cannot change the foreman''s log');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal((select count(*) from public.daily_logs where company_id = 'c0000000-0000-4000-8000-000000000001'), 0::bigint, 'Boom cannot see PEI logs');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
select tests.assert_equal((select count(*) from public.daily_log_photos), 1::bigint, 'the office sees log photos');
update public.daily_logs set submitted_at = null where id = 'd1000000-0000-4000-8000-000000000001';
select tests.assert_equal(
  (select submitted_at is null from public.daily_logs where id = 'd1000000-0000-4000-8000-000000000001'), true,
  'the office can send a log back to draft');
reset role;

-- Photo files in storage ----------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- Sam, writer of log …01
insert into storage.objects (bucket_id, name)
values ('daily-log-photos', 'c0000000-0000-4000-8000-000000000001/d1000000-0000-4000-8000-000000000001/a.jpg');
select tests.assert_refused($$
  insert into storage.objects (bucket_id, name)
  values ('daily-log-photos', 'c0000000-0000-4000-8000-000000000001/d1000000-0000-4000-8000-000000000002/b.jpg') $$,
  'Sam cannot upload photos to the foreman''s log');
select tests.assert_refused($$
  insert into storage.objects (bucket_id, name)
  values ('daily-log-photos', 'c0000000-0000-4000-8000-000000000002/d1000000-0000-4000-8000-000000000001/c.jpg') $$,
  'a photo must go under its log''s own company folder');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- Luis, PEI foreman
select tests.assert_equal(
  (select count(*) from storage.objects where bucket_id = 'daily-log-photos'), 1::bigint,
  'the foreman can open photos on his company''s logs');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000007'); -- Casey, Boom
select tests.assert_equal(
  (select count(*) from storage.objects where bucket_id = 'daily-log-photos'), 0::bigint,
  'Boom crews cannot open PEI log photos');
reset role;
