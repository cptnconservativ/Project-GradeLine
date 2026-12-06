-- =============================================================================
-- Location policy agreements. Demo people from supabase/seed.sql:
--   aa…01 Olivia, owner / org admin   aa…02 Pat, PEI office
--   aa…03 Luis, PEI foreman           aa…04 Sam, PEI operator
--   aa…05 Bailey, Boom admin          aa…07 Casey, Boom carpenter
-- Only rows for the made-up version 'v-test' are counted, so agreements left in
-- the demo database by clicking around don't affect the results.
-- =============================================================================

select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- Sam
insert into public.location_policy_acknowledgments (user_id, policy_version, platform, acknowledged_at)
values ('aa000000-0000-4000-8000-000000000004', 'v-test', 'android', '2020-01-01Z');
select tests.assert_equal((select count(*) from public.location_policy_acknowledgments where policy_version = 'v-test'), 1::bigint,
  'Sam records and sees his own agreement');
select tests.assert_refused($$
  insert into public.location_policy_acknowledgments (user_id, policy_version)
  values ('aa000000-0000-4000-8000-000000000003', 'v-test') $$,
  'Sam cannot agree on someone else''s behalf');
select tests.assert_refused($$
  insert into public.location_policy_acknowledgments (user_id, policy_version)
  values ('aa000000-0000-4000-8000-000000000004', 'v-test') $$,
  'one agreement per person per version');
select tests.assert_refused($$
  update public.location_policy_acknowledgments set acknowledged_at = now() - interval '1 year' $$,
  'Sam cannot change his agreement');
select tests.assert_refused($$ delete from public.location_policy_acknowledgments $$,
  'Sam cannot delete his agreement');
reset role;
select tests.assert_equal(
  (select (acknowledged_at > '2025-01-01Z', organization_id)::text from public.location_policy_acknowledgments
   where user_id = 'aa000000-0000-4000-8000-000000000004' and policy_version = 'v-test'),
  '(t,0a000000-0000-4000-8000-000000000001)', 'the database sets the time (no backdating) and the organization');

select tests.login_as('aa000000-0000-4000-8000-000000000007'); -- Casey
insert into public.location_policy_acknowledgments (user_id, policy_version, platform)
values ('aa000000-0000-4000-8000-000000000007', 'v-test', 'ios');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
select tests.assert_equal(
  (select string_agg(user_id::text, ',') from public.location_policy_acknowledgments where policy_version = 'v-test'),
  'aa000000-0000-4000-8000-000000000004', 'PEI office sees PEI people''s agreements only');
select tests.assert_refused($$ delete from public.location_policy_acknowledgments $$,
  'office staff cannot delete agreements');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
select tests.assert_equal((select count(*) from public.location_policy_acknowledgments where policy_version = 'v-test'), 0::bigint,
  'a foreman does not see other people''s agreements');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal(
  (select string_agg(user_id::text, ',') from public.location_policy_acknowledgments where policy_version = 'v-test'),
  'aa000000-0000-4000-8000-000000000007', 'Boom admin sees Boom people''s agreements only');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000001'); -- owner
select tests.assert_equal((select count(*) from public.location_policy_acknowledgments where policy_version = 'v-test'), 2::bigint,
  'the owner sees everyone''s agreements');
reset role;
