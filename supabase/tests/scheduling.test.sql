-- =============================================================================
-- Job scheduling: links, crash costs, holidays and rain days. Uses the demo
-- data from supabase/seed.sql:
--   aa…02 PEI office   aa…03 PEI foreman   aa…04 PEI operator   aa…05 Boom admin
--   P-2601 (f…01) items 5c…101–112;  Boom B-2601 (f…04) items 5c…201–212
-- =============================================================================

-- Field users: can see the schedule, can't change it --------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- PEI operator
select tests.assert_equal((select count(*) from public.schedule_links), 13::bigint, 'field users see their company''s schedule links');
select tests.assert_equal((select count(*) from public.company_holidays), 9::bigint, 'field users see their company''s holidays');
select tests.assert_equal((select count(*) from public.job_lost_days), 1::bigint, 'field users see rain days');
select tests.assert_equal((select count(*) from public.schedule_item_crash), 0::bigint, 'field users cannot see crash costs');
select tests.assert_refused($$
  insert into public.schedule_links (company_id, job_id, predecessor_id, successor_id)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',
          '5c000000-0000-4000-8000-000000000101', '5c000000-0000-4000-8000-000000000105')
$$, 'field users cannot link activities');
select tests.assert_refused($$
  insert into public.job_lost_days (company_id, job_id, day)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', '2026-12-08')
$$, 'field users cannot log rain days');
reset role;

-- Foremen: build the schedule and log rain days, but no costs -----------------
select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
insert into public.schedule_links (company_id, job_id, predecessor_id, successor_id, link_type, lag_days)
values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',
        '5c000000-0000-4000-8000-000000000101', '5c000000-0000-4000-8000-000000000105', 'SS', 1);
select tests.assert_equal((select count(*) from public.schedule_links), 14::bigint, 'foremen can link activities');
update public.schedule_items set duration_days = 8, optimistic_days = 6, pessimistic_days = 12
where id = '5c000000-0000-4000-8000-000000000105';
select tests.assert_equal((select duration_days from public.schedule_items where id = '5c000000-0000-4000-8000-000000000105'), 8,
  'foremen can change durations and PERT ranges');
insert into public.job_lost_days (company_id, job_id, day, reason)
values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', '2026-12-08', 'Snow');
select tests.assert_equal((select count(*) from public.job_lost_days), 2::bigint, 'foremen can log rain days');
select tests.assert_equal((select count(*) from public.schedule_item_crash), 0::bigint, 'foremen cannot see crash costs');
select tests.assert_refused($$
  insert into public.schedule_item_crash (item_id, company_id, crash_days, crash_cost_per_day)
  values ('5c000000-0000-4000-8000-000000000103', 'c0000000-0000-4000-8000-000000000001', 3, 100)
$$, 'foremen cannot enter crash costs');
select tests.assert_refused($$
  insert into public.company_holidays (company_id, day, name)
  values ('c0000000-0000-4000-8000-000000000001', '2027-12-24', 'Christmas Eve')
$$, 'foremen cannot change company holidays');
select tests.assert_no_rows_changed($$
  update public.jobs set finish_by = '2027-01-01' where id = 'f0000000-0000-4000-8000-000000000001'
$$, 'foremen cannot change the required finish date');
reset role;

-- Links can't cross jobs or companies ------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000001'); -- owner (both companies)
select tests.assert_refused($$
  insert into public.schedule_links (company_id, job_id, predecessor_id, successor_id)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',
          '5c000000-0000-4000-8000-000000000101', '5c000000-0000-4000-8000-000000000201')
$$, 'an activity cannot wait for an activity on another company''s job');
select tests.assert_refused($$
  insert into public.schedule_links (company_id, job_id, predecessor_id, successor_id)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',
          '5c000000-0000-4000-8000-000000000101', '5c000000-0000-4000-8000-000000000101')
$$, 'an activity cannot wait for itself');
select tests.assert_refused($$
  update public.schedule_items set optimistic_days = 9, pessimistic_days = 3
  where id = '5c000000-0000-4000-8000-000000000104'
$$, 'the optimistic estimate cannot be longer than the pessimistic one');
reset role;

-- Office: costs, holidays, required finish -----------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
select tests.assert_equal((select count(*) from public.schedule_item_crash), 8::bigint, 'office sees PEI crash costs only');
insert into public.schedule_item_crash (item_id, company_id, crash_days, crash_cost_per_day)
values ('5c000000-0000-4000-8000-000000000103', 'c0000000-0000-4000-8000-000000000001', 3, 950);
select tests.assert_equal((select count(*) from public.schedule_item_crash), 9::bigint, 'office can enter crash costs');
insert into public.company_holidays (company_id, day, name)
values ('c0000000-0000-4000-8000-000000000001', '2027-12-24', 'Christmas Eve');
update public.jobs set finish_by = '2027-05-21', work_days = 126 where id = 'f0000000-0000-4000-8000-000000000001';
select tests.assert_equal((select work_days from public.jobs where id = 'f0000000-0000-4000-8000-000000000001'), 126::smallint,
  'office can switch a job to six-day weeks');
select tests.assert_refused($$
  insert into public.schedule_item_crash (item_id, company_id, crash_days, crash_cost_per_day)
  values ('5c000000-0000-4000-8000-000000000201', 'c0000000-0000-4000-8000-000000000002', 3, 100)
$$, 'PEI office cannot enter Boom crash costs');
delete from public.schedule_items where id = '5c000000-0000-4000-8000-000000000105';
select tests.assert_equal(
  (select count(*) from public.schedule_links
   where predecessor_id = '5c000000-0000-4000-8000-000000000105' or successor_id = '5c000000-0000-4000-8000-000000000105'),
  0::bigint, 'deleting an activity removes its links');
reset role;

-- Boom can't see PEI's schedule details ---------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal(
  (select count(*) from public.job_lost_days where company_id = 'c0000000-0000-4000-8000-000000000001'),
  0::bigint, 'Boom cannot see PEI rain days');
select tests.assert_equal(
  (select count(*) from public.schedule_item_crash where company_id = 'c0000000-0000-4000-8000-000000000001'),
  0::bigint, 'Boom cannot see PEI crash costs');
select tests.assert_equal((select count(*) from public.schedule_item_crash), 7::bigint, 'Boom admin sees Boom crash costs');
reset role;
