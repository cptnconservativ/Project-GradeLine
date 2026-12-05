-- =============================================================================
-- Foreman crew clock-in / switch / clock-out. Uses the demo people from
-- supabase/seed.sql:
--   aa…03 Luis, PEI foreman (e…03)        aa…04 Sam, PEI operator (e…04)
--   aa…09 Drew, PEI laborer (e…09)        aa…10 Taylor, PEI pipelayer (e…10)
--   aa…08 Jordan, at PEI (e…81) and Boom (e…82)
--   aa…07 Casey, Boom carpenter (e…07)    aa…06 Riley, Boom super (e…06)
--   aa…02 PEI office
-- Jobs: f…01 P-2601 (PEI), f…02 P-2602 (PEI), f…05 Boom job.
-- Every test file runs in one transaction, so now() is the same moment for
-- the whole file: entries that a test later "switches" are started earlier.
-- =============================================================================

-- Clock in a crew -------------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman

-- Jordan is already on the clock at Boom (started an hour ago, as the
-- server would have recorded it).
reset role;
insert into public.time_entries (company_id, employment_id, job_id, clock_in)
values ('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000082',
        'f0000000-0000-4000-8000-000000000005', now() - interval '1 hour');
select tests.login_as('aa000000-0000-4000-8000-000000000003');

create temp table crew_result on commit drop as
select * from public.crew_clock_in(
  array[
    'e0000000-0000-4000-8000-000000000003',  -- the foreman himself
    'e0000000-0000-4000-8000-000000000009',
    'e0000000-0000-4000-8000-000000000010',
    'e0000000-0000-4000-8000-000000000081',  -- Jordan: already on the clock at Boom
    'e0000000-0000-4000-8000-000000000007'   -- Casey: a Boom employee
  ]::uuid[],
  'f0000000-0000-4000-8000-000000000001',
  'cd000000-0000-4000-8000-000000000003',
  43.5, -96.7, 12);

select tests.assert_equal((select count(*) from crew_result where ok), 3::bigint,
  'foreman clocks in three of the crew in one go');
select tests.assert_equal(
  (select message from crew_result where employment_id = 'e0000000-0000-4000-8000-000000000081') like '%already clocked in%',
  true, 'someone already on the clock at the other company is reported, not double-booked');
select tests.assert_equal(
  (select message from crew_result where employment_id = 'e0000000-0000-4000-8000-000000000007'),
  'Not an active employee of this company', 'a Boom employee cannot be clocked in to a PEI job');

select tests.assert_equal(
  (select count(*) from public.time_entries
   where status = 'open' and job_id = 'f0000000-0000-4000-8000-000000000001'
     and created_by = 'aa000000-0000-4000-8000-000000000003'
     and cost_code_id = 'cd000000-0000-4000-8000-000000000003'
     and clock_in_latitude = 43.5),
  3::bigint, 'crew entries record the job, task, location and who clocked them in');
reset role;

-- Field users can't use it ----------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- PEI operator
select tests.assert_refused($$
  select * from public.crew_clock_in(array['e0000000-0000-4000-8000-000000000004']::uuid[],
    'f0000000-0000-4000-8000-000000000001')
$$, 'field users cannot clock in a crew');
select tests.assert_equal(
  (select bool_and(not ok) from public.crew_clock_out(array['e0000000-0000-4000-8000-000000000009']::uuid[], 30)),
  true, 'field users cannot clock out a crew');
reset role;

-- Boom's superintendent can't touch PEI people --------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000006'); -- Boom super
select tests.assert_refused($$
  select * from public.crew_clock_in(array['e0000000-0000-4000-8000-000000000004']::uuid[],
    'f0000000-0000-4000-8000-000000000001')
$$, 'a Boom superintendent cannot clock in to a PEI job');
select tests.assert_equal(
  (select bool_and(not ok) from public.crew_clock_out(array['e0000000-0000-4000-8000-000000000009']::uuid[], 0)),
  true, 'a Boom superintendent cannot clock out PEI people');
reset role;

-- Switch the crew to another job --------------------------------------------
-- Move Drew's clock-in back an hour so the switch has time to close.
reset role;
update public.time_entries set clock_in = now() - interval '2 hours'
where employment_id in ('e0000000-0000-4000-8000-000000000009', 'e0000000-0000-4000-8000-000000000010')
  and status = 'open';

select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
select tests.assert_equal(
  (select message from public.crew_clock_in(array['e0000000-0000-4000-8000-000000000009']::uuid[],
     'f0000000-0000-4000-8000-000000000002') limit 1) like '%already clocked in%',
  true, 'without "switch", someone on the clock is not moved');

select tests.assert_equal(
  (select count(*) from public.crew_clock_in(
     array['e0000000-0000-4000-8000-000000000009', 'e0000000-0000-4000-8000-000000000010']::uuid[],
     'f0000000-0000-4000-8000-000000000002', null, null, null, null, true) where ok),
  2::bigint, 'switch moves the crew to another job');
select tests.assert_equal(
  (select count(*) from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000009' and status = 'submitted'
     and job_id = 'f0000000-0000-4000-8000-000000000001' and clock_out = now()),
  1::bigint, 'the old entry ends at the moment of the switch');
select tests.assert_equal(
  (select count(*) from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000009' and status = 'open'
     and job_id = 'f0000000-0000-4000-8000-000000000002' and clock_in = now()),
  1::bigint, 'the new entry starts at the same moment (no gap)');
reset role;

-- Clock the crew out ----------------------------------------------------------
reset role;
-- Make it a long day: drop their earlier (switched-from) shifts so the open
-- one can start 9 hours ago without overlapping them.
delete from public.time_entries
where employment_id in ('e0000000-0000-4000-8000-000000000010', 'e0000000-0000-4000-8000-000000000009')
  and status <> 'open';
update public.time_entries set clock_in = now() - interval '9 hours'
where employment_id = 'e0000000-0000-4000-8000-000000000010' and status = 'open';
update public.time_entries set clock_in = now() - interval '10 minutes'
where employment_id = 'e0000000-0000-4000-8000-000000000009' and status = 'open';

select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
create temp table out_result on commit drop as
select * from public.crew_clock_out(
  array[
    'e0000000-0000-4000-8000-000000000010',
    'e0000000-0000-4000-8000-000000000009',  -- only 10 minutes on: break too long
    'e0000000-0000-4000-8000-000000000004'   -- Sam: not on the clock
  ]::uuid[],
  30, 'Finished MH 5');

select tests.assert_equal((select count(*) from out_result where ok), 1::bigint, 'foreman clocks out the crew');
select tests.assert_equal(
  (select message from out_result where employment_id = 'e0000000-0000-4000-8000-000000000004'),
  'Not on the clock', 'someone not on the clock is reported');
select tests.assert_equal(
  (select ok from out_result where employment_id = 'e0000000-0000-4000-8000-000000000009'),
  false, 'a break longer than the shift is refused for that person only');
select tests.assert_equal(
  (select row(status::text, break_minutes, notes, clock_out_by)::text from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000010' and job_id = 'f0000000-0000-4000-8000-000000000002'),
  row('submitted', 30, 'Finished MH 5', 'aa000000-0000-4000-8000-000000000003'::uuid)::text,
  'crew clock-out sends the time for approval, with the break, note and who clocked them out');
select tests.assert_equal(
  (select status::text from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000009' and job_id = 'f0000000-0000-4000-8000-000000000002'),
  'open', 'that person is still on the clock');
reset role;

-- Nobody can fake who clocked them out -----------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- PEI operator
insert into public.time_entries (company_id, employment_id, job_id, clock_in)
values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
        'f0000000-0000-4000-8000-000000000001', now() - interval '3 hours');
update public.time_entries
set clock_out = now(), status = 'submitted', clock_out_by = 'aa000000-0000-4000-8000-000000000002'
where employment_id = 'e0000000-0000-4000-8000-000000000004' and status = 'open';
select tests.assert_equal(
  (select clock_out_by from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000004' and clock_out = now()),
  'aa000000-0000-4000-8000-000000000004'::uuid, 'clock_out_by is always the person who actually clocked out');
reset role;

-- Office can clock out anyone at their company ------------------------------
update public.time_entries set clock_in = now() - interval '8 hours'
where employment_id = 'e0000000-0000-4000-8000-000000000003' and status = 'open';
select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
select tests.assert_equal(
  (select ok from public.crew_clock_out(array['e0000000-0000-4000-8000-000000000003']::uuid[], 30)),
  true, 'office can clock out someone who forgot');
reset role;

-- Offline punches -----------------------------------------------------------------
-- The phone sends a punch made with no signal: its own id, the phone's time,
-- and the offline flag. Sending it again is refused as a duplicate.
select tests.login_as('aa000000-0000-4000-8000-000000000007'); -- Casey, Boom carpenter
insert into public.time_entries (id, client_id, company_id, employment_id, job_id, clock_in, clock_in_offline)
values ('0f000000-0000-4000-8000-000000000001', '0f000000-0000-4000-8000-000000000001',
        'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000007',
        'f0000000-0000-4000-8000-000000000005', now() - interval '3 hours', true);
select tests.assert_equal(
  (select clock_in_offline from public.time_entries where id = '0f000000-0000-4000-8000-000000000001'),
  true, 'a punch made with no signal is kept with its phone time and flagged');
select tests.assert_refused($$
  insert into public.time_entries (id, client_id, company_id, employment_id, job_id, clock_in, clock_in_offline)
  values ('0f000000-0000-4000-8000-000000000001', '0f000000-0000-4000-8000-000000000001',
          'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000007',
          'f0000000-0000-4000-8000-000000000005', now() - interval '3 hours', true) $$,
  'sending the same offline punch twice does not create a second shift');
select tests.assert_refused($$
  update public.time_entries set clock_out = now() + interval '2 hours', status = 'submitted'
  where id = '0f000000-0000-4000-8000-000000000001' $$,
  'a phone cannot punch out in the future');
update public.time_entries set clock_out = now() - interval '1 hour', status = 'submitted', clock_out_offline = true
where id = '0f000000-0000-4000-8000-000000000001';
select tests.assert_equal(
  (select (status, clock_out_offline)::text from public.time_entries where id = '0f000000-0000-4000-8000-000000000001'),
  '(submitted,t)', 'an offline clock-out syncs later');
reset role;
