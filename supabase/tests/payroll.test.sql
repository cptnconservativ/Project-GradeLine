-- =============================================================================
-- Payroll export: who can export, exported time is locked, undo.
-- Demo people: aa…02 PEI office, aa…03 PEI foreman, aa…04 Sam (e…04),
-- aa…05 Boom admin, aa…01 owner. Sam's week of Nov 22, 2026 is approved.
-- =============================================================================

create temp table sam_week on commit drop as
select id from public.time_entries
where employment_id = 'e0000000-0000-4000-8000-000000000004'
  and clock_in >= '2026-11-22 00:00-06' and clock_in < '2026-11-29 00:00-06';
grant select on sam_week to authenticated;

select tests.assert_equal((select count(*) from sam_week), 5::bigint, 'seed: Sam has five approved shifts the week of Nov 22');

create temp table sam_lines on commit drop as
select jsonb_agg(jsonb_build_object('entry_id', id, 'regular_minutes', 480, 'overtime_minutes', 120)) as lines from sam_week;
grant select on sam_lines to authenticated;

-- Foreman and Boom can't export PEI time ----------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
select tests.assert_refused($$
  select public.record_payroll_export('c0000000-0000-4000-8000-000000000001', '2026-11-22',
    (select lines from sam_lines), 'iif', 'csv') $$, 'foremen cannot export payroll');
select tests.assert_equal((select count(*) from public.payroll_exports), 0::bigint, 'foremen cannot see payroll exports');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_refused($$
  select public.record_payroll_export('c0000000-0000-4000-8000-000000000001', '2026-11-22',
    (select lines from sam_lines), 'iif', 'csv') $$, 'Boom admin cannot export PEI payroll');
reset role;

-- Nobody can mark time exported by hand ------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
select tests.assert_refused($$
  update public.time_entries set status = 'exported' where id = (select id from sam_week limit 1) $$,
  'time can only be marked exported through the export');

-- Office exports ------------------------------------------------------------------
create temp table the_export on commit drop as
select public.record_payroll_export('c0000000-0000-4000-8000-000000000001', '2026-11-22',
  (select lines from sam_lines), 'IIF FILE', 'CSV FILE') as id;

select tests.assert_equal(
  (select count(*) from public.time_entries t join sam_week w on w.id = t.id
   where t.status = 'exported' and t.exported_at is not null and t.exported_overtime_minutes = 120
     and t.payroll_export_id = (select id from the_export)),
  5::bigint, 'office export marks the shifts exported and records the split');
select tests.assert_equal(
  (select (entry_count, regular_minutes, overtime_minutes, file_iif, created_by)::text from public.payroll_exports where id = (select id from the_export)),
  '(5,2400,600,"IIF FILE",aa000000-0000-4000-8000-000000000002)', 'the export keeps the file and totals');

select tests.assert_refused($$
  update public.time_entries set notes = 'changed' where id = (select id from sam_week limit 1) $$,
  'even the office cannot edit exported time');
select tests.assert_no_rows_changed($$
  delete from public.time_entries where id = (select id from sam_week limit 1) $$,
  'exported time cannot be deleted');
select tests.assert_refused($$
  select public.record_payroll_export('c0000000-0000-4000-8000-000000000001', '2026-11-22',
    (select lines from sam_lines), 'iif', 'csv') $$, 'the same shifts cannot be exported twice');
select tests.assert_no_rows_changed($$
  delete from public.payroll_exports where id = (select id from the_export) $$,
  'exports cannot be deleted');
reset role;

-- Others can't see the export --------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal((select count(*) from public.payroll_exports), 0::bigint, 'Boom admin cannot see PEI exports');
select tests.assert_refused($$ select public.undo_payroll_export((select id from the_export)) $$, 'Boom admin cannot undo a PEI export');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- Sam
select tests.assert_equal((select count(*) from public.payroll_exports), 0::bigint, 'field users cannot see payroll exports');
select tests.assert_equal(
  (select count(*) from public.time_entries t join sam_week w on w.id = t.id where t.status = 'exported'),
  5::bigint, 'Sam sees his own time as sent to payroll');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000001'); -- owner
select tests.assert_equal((select count(*) from public.payroll_exports), 1::bigint, 'the owner sees the export');
reset role;

-- Undo --------------------------------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
select public.undo_payroll_export((select id from the_export));
select tests.assert_equal(
  (select count(*) from public.time_entries t join sam_week w on w.id = t.id
   where t.status = 'approved' and t.payroll_export_id is null and t.exported_at is null
     and t.exported_overtime_minutes is null and t.approved_by is null),
  5::bigint, 'undo puts the shifts back to approved and keeps who approved them');
select tests.assert_equal(
  (select undone_by from public.payroll_exports where id = (select id from the_export)),
  'aa000000-0000-4000-8000-000000000002'::uuid, 'undo records who undid it');
select tests.assert_refused($$ select public.undo_payroll_export((select id from the_export)) $$, 'an export can only be undone once');

update public.time_entries set notes = 'fixed after undo' where id = (select id from sam_week limit 1);
select tests.assert_equal(
  (select count(*) from public.time_entries where notes = 'fixed after undo'), 1::bigint,
  'after undo the office can fix the time');
reset role;
