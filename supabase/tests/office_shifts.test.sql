-- =============================================================================
-- Shifts the office adds by hand, changing a shift's job/task/machine, and the
-- no-overlap rule. Demo people from supabase/seed.sql:
--   aa…02 PEI office   aa…03 Luis, PEI foreman (e…03)   aa…04 Sam (e…04)
--   aa…05 Boom admin   aa…08 Jordan, at PEI (e…81) and Boom (e…82)
-- Jobs: f…01 P-2601 and f…02 P-2602 (PEI), f…05 Boom job. Task cd…03 is PEI.
-- Dates are in early November 2026, before any seed time.
-- =============================================================================

-- The office adds a missing shift ---------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
insert into public.time_entries
  (id, company_id, employment_id, job_id, cost_code_id, clock_in, clock_out, break_minutes, status, entered_by_office, review_note)
values
  ('7e000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
   'f0000000-0000-4000-8000-000000000001', 'cd000000-0000-4000-8000-000000000003',
   '2026-11-10 13:00Z', '2026-11-10 23:00Z', 30, 'submitted', true, 'Added by the office: forgot phone');
reset role;
select tests.assert_equal(
  (select (entered_by_office, status, created_by)::text from public.time_entries where id = '7e000000-0000-4000-8000-000000000001'),
  '(t,submitted,aa000000-0000-4000-8000-000000000002)', 'office adds a whole shift, marked as entered by the office');

-- Overlaps are refused, back-to-back shifts are fine --------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002');
select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in, clock_out, status)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
          'f0000000-0000-4000-8000-000000000002', '2026-11-10 22:00Z', '2026-11-11 01:00Z', 'submitted') $$,
  'a shift that overlaps another of the same person is refused');
insert into public.time_entries (company_id, employment_id, job_id, clock_in, clock_out, status)
values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
        'f0000000-0000-4000-8000-000000000002', '2026-11-10 23:00Z', '2026-11-11 01:00Z', 'submitted');
select tests.assert_equal(
  (select count(*) from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000004' and clock_in::date = '2026-11-10'),
  2::bigint, 'a shift starting when the last one ended (switching jobs) is fine');
select tests.assert_refused($$
  update public.time_entries set clock_out = '2026-11-10 23:30Z' where id = '7e000000-0000-4000-8000-000000000001' $$,
  'stretching a shift over the next one is refused');

-- Jordan works at both companies: overlaps are checked across them.
select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in, clock_out, status)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000081',
          'f0000000-0000-4000-8000-000000000001', '2026-11-12 14:00Z', '2026-11-12 22:00Z', 'submitted');
  insert into public.time_entries (company_id, employment_id, job_id, clock_in, clock_out, status)
  values ('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000082',
          'f0000000-0000-4000-8000-000000000005', '2026-11-12 20:00Z', '2026-11-12 23:00Z', 'submitted') $$,
  'overlapping shifts at two companies for the same person are refused');
reset role;

-- Changing the job, task or machine -------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002');
update public.time_entries
set job_id = 'f0000000-0000-4000-8000-000000000002', cost_code_id = null
where id = '7e000000-0000-4000-8000-000000000001';
select tests.assert_equal(
  (select job_id::text from public.time_entries where id = '7e000000-0000-4000-8000-000000000001'),
  'f0000000-0000-4000-8000-000000000002', 'office moves a shift to another job of the same company');
select tests.assert_refused($$
  update public.time_entries set job_id = 'f0000000-0000-4000-8000-000000000005'
  where id = '7e000000-0000-4000-8000-000000000001' $$,
  'a PEI shift cannot be moved to a Boom job');
reset role;

-- Only the office can set or clear the mark -------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
insert into public.time_entries (id, company_id, employment_id, job_id, clock_in, clock_out, status, entered_by_office)
values ('7e000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003',
        'f0000000-0000-4000-8000-000000000001', '2026-11-13 13:00Z', '2026-11-13 22:00Z', 'submitted', true);
reset role;
select tests.assert_equal(
  (select entered_by_office from public.time_entries where id = '7e000000-0000-4000-8000-000000000002'),
  false, 'a foreman cannot mark time as entered by the office');

select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- Sam
update public.time_entries set entered_by_office = false, notes = 'my note'
where id = '7e000000-0000-4000-8000-000000000001';
reset role;
select tests.assert_equal(
  (select entered_by_office from public.time_entries where id = '7e000000-0000-4000-8000-000000000001'),
  true, 'an employee cannot clear the office mark on their own shift');

-- The Boom admin can't add time for PEI people.
select tests.login_as('aa000000-0000-4000-8000-000000000005');
select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in, clock_out, status, entered_by_office)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
          'f0000000-0000-4000-8000-000000000001', '2026-11-14 13:00Z', '2026-11-14 22:00Z', 'submitted', true) $$,
  'Boom admin cannot add shifts for PEI people');
reset role;
