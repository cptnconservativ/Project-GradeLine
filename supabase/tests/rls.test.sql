-- =============================================================================
-- Who can see and change what. Uses the demo people from supabase/seed.sql.
-- =============================================================================

-- Owner (org admin) ----------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000001');
select tests.assert_equal((select count(*) from public.companies), 2::bigint, 'owner sees both companies');
select tests.assert_equal((select count(*) from public.jobs), 7::bigint, 'owner sees every job');
select tests.assert_equal((select count(*) from public.time_entries), 15::bigint, 'owner sees all time');
reset role;

-- PEI field operator ---------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000004');
select tests.assert_equal((select count(*) from public.companies), 1::bigint, 'PEI operator sees only PEI');
select tests.assert_equal(
  (select count(*) from public.jobs where company_id = 'c0000000-0000-4000-8000-000000000002'),
  0::bigint, 'PEI operator cannot see Boom jobs');
select tests.assert_equal((select count(*) from public.time_entries), 7::bigint, 'PEI operator sees only their own time');
select tests.assert_equal((select count(*) from public.equipment), 6::bigint, 'PEI operator sees PEI equipment only');

-- can clock in on a PEI job
insert into public.time_entries (company_id, employment_id, job_id, cost_code_id, clock_in)
values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
        'f0000000-0000-4000-8000-000000000001', 'cd000000-0000-4000-8000-000000000002', now());
select tests.assert_equal((select count(*) from public.time_entries where status = 'open'), 1::bigint, 'PEI operator can clock in');

select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
          'f0000000-0000-4000-8000-000000000003', now())
$$, 'cannot be clocked in twice at the same company');

select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003',
          'f0000000-0000-4000-8000-000000000001', now())
$$, 'field user cannot clock in someone else');

select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in, clock_out, status)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004',
          'f0000000-0000-4000-8000-000000000001', now() - interval '9 hours', now() - interval '1 hour', 'approved')
$$, 'field user cannot create approved time');

select tests.assert_refused($$
  update public.time_entries set status = 'approved'
  where employment_id = 'e0000000-0000-4000-8000-000000000004' and status = 'submitted'
$$, 'field user cannot approve their own time');

select tests.assert_no_rows_changed($$
  update public.time_entries set notes = 'changed'
  where employment_id = 'e0000000-0000-4000-8000-000000000004' and status = 'approved'
$$, 'field user cannot edit their approved time');

select tests.assert_no_rows_changed($$
  update public.jobs set name = 'hacked'
$$, 'field user cannot edit jobs');

select tests.assert_refused($$
  update public.profiles set is_org_admin = true where id = 'aa000000-0000-4000-8000-000000000004'
$$, 'field user cannot make themselves an admin');

update public.profiles set phone = '605-555-0199' where id = 'aa000000-0000-4000-8000-000000000004';
select tests.assert_equal(
  (select phone from public.profiles where id = 'aa000000-0000-4000-8000-000000000004'),
  '605-555-0199', 'people can update their own phone number');
reset role;

-- PEI foreman ----------------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000003');
-- 4 seeded PEI entries + the operator's clock-in above
select tests.assert_equal((select count(*) from public.time_entries), 14::bigint, 'PEI foreman sees all PEI time (crew)');

insert into public.time_entries (company_id, employment_id, job_id, clock_in)
values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000081',
        'f0000000-0000-4000-8000-000000000001', now());
select tests.assert_equal(
  (select created_by from public.time_entries where employment_id = 'e0000000-0000-4000-8000-000000000081' and status = 'open'),
  'aa000000-0000-4000-8000-000000000003'::uuid, 'foreman can clock in a crew member, and is recorded as creator');

select tests.assert_refused($$
  update public.time_entries set status = 'approved' where status = 'submitted'
$$, 'foreman cannot approve time');

select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in)
  values ('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000007',
          'f0000000-0000-4000-8000-000000000005', now())
$$, 'PEI foreman cannot clock in Boom employees');
reset role;

-- PEI office -----------------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002');
update public.time_entries set status = 'approved'
where employment_id = 'e0000000-0000-4000-8000-000000000004' and status = 'submitted';
select tests.assert_equal(
  (select approved_by from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000004' and clock_in::date = '2026-12-01'),
  'aa000000-0000-4000-8000-000000000002'::uuid, 'office can approve time, and the approver is recorded');

select tests.assert_no_rows_changed($$
  update public.time_entries set status = 'approved' where company_id = 'c0000000-0000-4000-8000-000000000002'
$$, 'PEI office cannot approve Boom time');

select tests.assert_refused($$
  insert into public.employments (company_id, user_id, role)
  values ('c0000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000007', 'admin')
$$, 'office (not admin) cannot add people or roles');

insert into public.jobs (company_id, number, name, job_type)
values ('c0000000-0000-4000-8000-000000000001', 'P-2699', 'Test house dig', 'house_dig');
select tests.assert_equal((select count(*) from public.jobs where number = 'P-2699'), 1::bigint, 'office can create jobs');
reset role;

-- Person who works for both companies ----------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000008');
select tests.assert_equal((select count(*) from public.companies), 2::bigint, 'dual employee sees both companies');
-- 2 seeded entries (one per company) + the foreman's crew clock-in above
select tests.assert_equal((select count(*) from public.time_entries), 3::bigint, 'dual employee sees their own time at both');

-- The foreman clocked Jordan in at PEI above.
select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in)
  values ('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000082',
          'f0000000-0000-4000-8000-000000000005', now())
$$, 'cannot be on the clock at Boom while already clocked in at PEI');

select tests.assert_refused($$
  insert into public.time_entries (company_id, employment_id, job_id, clock_in, clock_out, status)
  values ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000081',
          'f0000000-0000-4000-8000-000000000005', now() - interval '2 hours', now(), 'submitted')
$$, 'PEI time cannot be put on a Boom job');
reset role;

-- Audit trail ----------------------------------------------------------------
select tests.assert_equal(
  (select count(*) from public.time_entry_events e
   join public.time_entries t on t.id = e.time_entry_id
   where t.employment_id = 'e0000000-0000-4000-8000-000000000004' and e.action = 'update'
     and e.new_values ->> 'status' = 'approved' and e.changed_by is not null),
  1::bigint, 'the approval was written to the audit trail');

select tests.login_as('aa000000-0000-4000-8000-000000000002');
select tests.assert_refused($$
  delete from public.time_entry_events
$$, 'nobody can delete the audit trail through the app');
reset role;

-- Signed-out visitors --------------------------------------------------------
set local role anon;
select tests.assert_refused($$ select count(*) from public.jobs $$, 'signed-out visitors cannot read anything');
reset role;

-- Office review notes ---------------------------------------------------------
-- The office sends an entry back with a reason; the employee can't erase it.
select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
update public.time_entries set status = 'rejected', review_note = 'Wrong job'
where employment_id = 'e0000000-0000-4000-8000-000000000081' and status = 'submitted';
select tests.assert_equal(
  (select count(*) from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000081' and status = 'rejected' and review_note = 'Wrong job'),
  1::bigint, 'office can send time back with a note');

select tests.login_as('aa000000-0000-4000-8000-000000000008'); -- the employee
update public.time_entries set review_note = null, status = 'submitted'
where employment_id = 'e0000000-0000-4000-8000-000000000081' and status = 'rejected';
select tests.assert_equal(
  (select review_note from public.time_entries
   where employment_id = 'e0000000-0000-4000-8000-000000000081' and job_id = 'f0000000-0000-4000-8000-000000000002'),
  'Wrong job'::text, 'employee cannot erase the office''s note');
reset role;
