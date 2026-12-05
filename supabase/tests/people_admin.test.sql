-- =============================================================================
-- People and logins: who may administer whom, same-organization rule, and
-- "no active job, no login". Demo people from supabase/seed.sql:
--   aa…01 Olivia, owner / org admin      aa…02 Pat, PEI office
--   aa…04 Sam, PEI operator (e…04)       aa…05 Bailey, Boom admin (e…05)
--   aa…07 Casey, Boom carpenter (e…07)   aa…08 Jordan, PEI (e…81) and Boom (e…82)
-- Companies: c…01 PEI, c…02 Boom.
-- =============================================================================

-- Who may reset a password or change someone's details ------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal(public.can_admin_person('aa000000-0000-4000-8000-000000000007'), true,
  'Boom admin can administer a Boom carpenter');
select tests.assert_equal(public.can_admin_person('aa000000-0000-4000-8000-000000000004'), false,
  'Boom admin cannot administer a PEI operator');
select tests.assert_equal(public.can_admin_person('aa000000-0000-4000-8000-000000000008'), false,
  'Boom admin cannot administer someone who also works for PEI');
select tests.assert_equal(public.can_admin_person('aa000000-0000-4000-8000-000000000001'), false,
  'Boom admin cannot administer the owner');
select tests.assert_equal(public.can_admin_person('aa000000-0000-4000-8000-000000000005'), false,
  'nobody administers their own login here (they change their own password)');

select public.update_person('aa000000-0000-4000-8000-000000000007', '  Casey Carpenter Jr ', '605-555-0177');
select tests.assert_refused($$
  select public.update_person('aa000000-0000-4000-8000-000000000004', 'Someone Else', null) $$,
  'Boom admin cannot rename a PEI person');
reset role;
select tests.assert_equal(
  (select (full_name, phone)::text from public.profiles where id = 'aa000000-0000-4000-8000-000000000007'),
  '("Casey Carpenter Jr",605-555-0177)', 'Boom admin fixes a carpenter''s name and phone');

select tests.login_as('aa000000-0000-4000-8000-000000000001'); -- owner
select tests.assert_equal(public.can_admin_person('aa000000-0000-4000-8000-000000000008'), true,
  'the owner (org admin) can administer anyone in the organization');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
select tests.assert_equal(public.can_admin_person('aa000000-0000-4000-8000-000000000004'), false,
  'office staff cannot reset passwords');
select tests.assert_no_rows_changed($$
  update public.employments set role = 'admin' where id = 'e0000000-0000-4000-8000-000000000004' $$,
  'office staff cannot change roles');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- Sam
select tests.assert_refused($$ select public.sync_login_access('aa000000-0000-4000-8000-000000000004') $$,
  'a signed-in user cannot call the login switch directly');
reset role;

-- Same organization -------------------------------------------------------------
insert into public.organizations (id, name) values ('0a000000-0000-4000-8000-00000000ff01', 'Other outfit');
insert into auth.users (id, email) values ('aa000000-0000-4000-8000-00000000ff01', 'stranger@example.com');
insert into public.profiles (id, organization_id, full_name)
values ('aa000000-0000-4000-8000-00000000ff01', '0a000000-0000-4000-8000-00000000ff01', 'Stranger');
select tests.login_as('aa000000-0000-4000-8000-000000000005');
select tests.assert_refused($$
  insert into public.employments (company_id, user_id) values
  ('c0000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-00000000ff01') $$,
  'a person from another organization cannot be added to Boom');
reset role;

-- No active job, no login -------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
update public.employments set active = false where id = 'e0000000-0000-4000-8000-000000000007';
reset role;
select tests.assert_equal(
  (select banned_until from auth.users where id = 'aa000000-0000-4000-8000-000000000007'),
  '2999-12-31 00:00:00+00'::timestamptz, 'switching off a person''s only job blocks their login');

select tests.login_as('aa000000-0000-4000-8000-000000000005');
update public.employments set active = true where id = 'e0000000-0000-4000-8000-000000000007';
update public.employments set active = false where id = 'e0000000-0000-4000-8000-000000000082';
reset role;
select tests.assert_equal(
  (select banned_until from auth.users where id = 'aa000000-0000-4000-8000-000000000007'),
  null::timestamptz, 'switching the job back on lets them sign in again');
select tests.assert_equal(
  (select banned_until from auth.users where id = 'aa000000-0000-4000-8000-000000000008'),
  null::timestamptz, 'someone still active at the other company keeps their login');

update public.employments set active = false where id = 'e0000000-0000-4000-8000-000000000081';
select tests.assert_equal(
  (select banned_until from auth.users where id = 'aa000000-0000-4000-8000-000000000008'),
  '2999-12-31 00:00:00+00'::timestamptz, 'with no active job left anywhere, the login is blocked');

-- A ban with an end date (set some other way) is left alone.
update auth.users set banned_until = '2030-01-01Z' where id = 'aa000000-0000-4000-8000-000000000004';
update public.employments set labor_class = 'Operator' , active = true where id = 'e0000000-0000-4000-8000-000000000004';
select tests.assert_equal(
  (select banned_until from auth.users where id = 'aa000000-0000-4000-8000-000000000004'),
  '2030-01-01Z'::timestamptz, 'a ban with an end date is not lifted by the job switch');
