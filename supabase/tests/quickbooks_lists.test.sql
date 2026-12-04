-- =============================================================================
-- QuickBooks lists: employee roster, service items, QuickBooks names.
-- aa…02 PEI office, aa…03 PEI foreman, aa…04 Sam (e…04), aa…05 Boom admin.
-- =============================================================================

-- Office adds roster names and service items --------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
insert into public.qb_employees (id, company_id, qb_name, first_name, last_name, active) values
  ('9b000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Operator, Sam', 'Sam', 'Operator', true),
  ('9b000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Someone New', null, null, true);
insert into public.qb_service_items (company_id, name) values ('c0000000-0000-4000-8000-000000000001', 'Excavation');
select tests.assert_equal((select count(*) from public.qb_employees), 2::bigint, 'office can add QuickBooks employees');
select tests.assert_equal((select count(*) from public.qb_service_items), 1::bigint, 'office can add service items');

select tests.assert_refused($$
  insert into public.qb_employees (company_id, qb_name) values ('c0000000-0000-4000-8000-000000000002', 'Boom Person') $$,
  'PEI office cannot add to the Boom roster');

-- Linking sets the payroll name ----------------------------------------------------
select public.link_qb_employee('9b000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004');
reset role;
select tests.assert_equal(
  (select qb_employee_name from public.employments where id = 'e0000000-0000-4000-8000-000000000004'),
  'Operator, Sam', 'linking a roster name sets the employee''s QuickBooks name');
select tests.login_as('aa000000-0000-4000-8000-000000000002');

-- Linking the same person to another roster name moves the link.
select public.link_qb_employee('9b000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000004');
select tests.assert_equal(
  (select employment_id from public.qb_employees where id = '9b000000-0000-4000-8000-000000000001'), null::uuid,
  'a person is linked to one roster name at a time');

select tests.assert_refused($$
  select public.link_qb_employee('9b000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000007') $$,
  'cannot link a PEI roster name to a Boom employee');

-- Office (not admin) can set a QuickBooks name but nothing else on the employment.
select public.set_employee_qb_name('e0000000-0000-4000-8000-000000000009', 'Laborer, Drew');
select tests.assert_no_rows_changed($$
  update public.employments set role = 'admin' where id = 'e0000000-0000-4000-8000-000000000009' $$,
  'office still cannot change roles directly');
reset role;
select tests.assert_equal(
  (select (qb_employee_name, role)::text from public.employments where id = 'e0000000-0000-4000-8000-000000000009'),
  '("Laborer, Drew",field)', 'office set the QuickBooks name only');

-- Unlink.
select tests.login_as('aa000000-0000-4000-8000-000000000002');
select public.link_qb_employee('9b000000-0000-4000-8000-000000000002', null);
reset role;
select tests.assert_equal(
  (select qb_employee_name from public.employments where id = 'e0000000-0000-4000-8000-000000000004'),
  null::text, 'unlinking clears the QuickBooks name it had set');

-- Who can't see or change it ---------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
select tests.assert_equal((select count(*) from public.qb_employees), 0::bigint, 'foremen cannot see the QuickBooks roster');
select tests.assert_equal((select count(*) from public.qb_service_items), 0::bigint, 'foremen cannot see service items');
select tests.assert_refused($$ select public.set_employee_qb_name('e0000000-0000-4000-8000-000000000004', 'X') $$,
  'foremen cannot set QuickBooks names');
select tests.assert_refused($$ select public.link_qb_employee('9b000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004') $$,
  'foremen cannot link roster names');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- Sam
select tests.assert_equal((select count(*) from public.qb_employees), 0::bigint, 'field users cannot see the roster');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal((select count(*) from public.qb_employees), 0::bigint, 'Boom admin cannot see the PEI roster');
select tests.assert_refused($$ select public.set_employee_qb_name('e0000000-0000-4000-8000-000000000004', 'X') $$,
  'Boom admin cannot set PEI QuickBooks names');
select tests.assert_no_rows_changed($$ delete from public.qb_service_items $$, 'Boom admin cannot delete PEI service items');
reset role;

-- Deleting an employment keeps the roster row, just unlinked.
select tests.login_as('aa000000-0000-4000-8000-000000000002');
select public.link_qb_employee('9b000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002');
reset role;
delete from public.employments where id = 'e0000000-0000-4000-8000-000000000002';
select tests.assert_equal(
  (select (company_id, employment_id)::text from public.qb_employees where id = '9b000000-0000-4000-8000-000000000002'),
  '(c0000000-0000-4000-8000-000000000001,)', 'removing an employment leaves the roster name, unlinked');
