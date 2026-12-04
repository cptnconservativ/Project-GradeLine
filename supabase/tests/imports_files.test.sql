-- =============================================================================
-- Buildertrend imports, schedules, job files and file storage: who can see and
-- change what. Uses the demo people from supabase/seed.sql.
--   aa…02 PEI office   aa…03 PEI foreman   aa…04 PEI operator
--   aa…05 Boom admin   aa…01 owner
-- =============================================================================

-- Imports (office only) ------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
insert into public.import_batches (id, company_id, kind, file_name, row_count)
values ('1b000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'bt_time', 'pei-week.xlsx', 1);
insert into public.imported_time_entries
  (batch_id, company_id, source_row, employee_name, employment_id, job_name, job_id, work_date, total_minutes)
values ('1b000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 4,
        'Operator, Sam', 'e0000000-0000-4000-8000-000000000004', 'P-2601', 'f0000000-0000-4000-8000-000000000001',
        '2026-11-30', 600);
select tests.assert_equal((select count(*) from public.imported_time_entries), 1::bigint, 'office can import Buildertrend time');
select tests.assert_equal(
  (select uploaded_by from public.import_batches where id = '1b000000-0000-4000-8000-000000000001'),
  'aa000000-0000-4000-8000-000000000002'::uuid, 'the import records who uploaded it');

select tests.assert_refused($$
  insert into public.imported_time_entries (batch_id, company_id, source_row, employee_name, job_name, job_id, work_date, total_minutes)
  values ('1b000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 5,
          'Sam', 'B-2601', 'f0000000-0000-4000-8000-000000000004', '2026-11-30', 60)
$$, 'imported PEI time cannot be matched to a Boom job');

select tests.assert_refused($$
  insert into public.import_batches (company_id, kind, file_name)
  values ('c0000000-0000-4000-8000-000000000002', 'bt_time', 'boom.xlsx')
$$, 'PEI office cannot import into Boom');

insert into public.name_mappings (company_id, kind, source_key, target_id)
values ('c0000000-0000-4000-8000-000000000001', 'employee', 'sammy o', 'e0000000-0000-4000-8000-000000000004');
select tests.assert_equal((select count(*) from public.name_mappings), 1::bigint, 'office can save a name match');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
select tests.assert_equal((select count(*) from public.imported_time_entries), 0::bigint, 'foremen cannot see imported time');
select tests.assert_equal((select count(*) from public.import_batches), 0::bigint, 'foremen cannot see imports');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- PEI operator
select tests.assert_equal((select count(*) from public.imported_time_entries), 0::bigint, 'field users cannot see imported time');
select tests.assert_equal((select count(*) from public.name_mappings), 0::bigint, 'field users cannot see name matches');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal((select count(*) from public.imported_time_entries), 0::bigint, 'Boom admin cannot see PEI imported time');
select tests.assert_no_rows_changed($$
  delete from public.import_batches
$$, 'Boom admin cannot delete PEI imports');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000002'); -- PEI office
delete from public.import_batches where id = '1b000000-0000-4000-8000-000000000001';
select tests.assert_equal((select count(*) from public.imported_time_entries), 0::bigint, 'deleting an import removes its rows (undo)');
reset role;

-- Schedule -------------------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- PEI operator
select tests.assert_equal((select count(*) from public.schedule_items), 14::bigint, 'field users see their company''s schedule');
select tests.assert_equal(
  (select count(*) from public.schedule_items where company_id = 'c0000000-0000-4000-8000-000000000002'),
  0::bigint, 'and not the other company''s');
select tests.assert_refused($$
  insert into public.schedule_items (company_id, job_id, title, start_date, end_date)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'x', '2026-12-01', '2026-12-01')
$$, 'field users cannot add schedule items');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
insert into public.schedule_items (company_id, job_id, title, start_date, end_date)
values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'Storm sewer', '2026-12-14', '2026-12-16');
select tests.assert_equal((select count(*) from public.schedule_items), 15::bigint, 'foremen can add schedule items');
select tests.assert_no_rows_changed($$
  delete from public.schedule_items
$$, 'foremen cannot delete schedule items');
select tests.assert_refused($$
  insert into public.schedule_items (company_id, job_id, title, start_date, end_date)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'x', '2026-12-10', '2026-12-01')
$$, 'a schedule item cannot end before it starts');
reset role;

-- Job files (the list) -------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
insert into public.job_files (company_id, job_id, category, file_name, storage_path)
values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'plan', 'C-101 Utility Plan.pdf',
        'c0000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000001/abc-C-101 Utility Plan.pdf');
select tests.assert_equal((select count(*) from public.job_files), 1::bigint, 'foremen can add plans to a job');
select tests.assert_refused($$
  insert into public.job_files (company_id, job_id, file_name, storage_path)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'x.pdf',
          'c0000000-0000-4000-8000-000000000002/f0000000-0000-4000-8000-000000000004/x.pdf')
$$, 'a file record must point into its own company and job folder');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- PEI operator
select tests.assert_equal((select count(*) from public.job_files), 1::bigint, 'crews can see the plans');
select tests.assert_refused($$
  insert into public.job_files (company_id, job_id, file_name, storage_path)
  values ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 'x.pdf',
          'c0000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000001/x.pdf')
$$, 'field users cannot upload files yet');
select tests.assert_no_rows_changed($$
  delete from public.job_files
$$, 'field users cannot delete files');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal((select count(*) from public.job_files), 0::bigint, 'Boom cannot see PEI files');
reset role;

-- File storage ---------------------------------------------------------------
select tests.login_as('aa000000-0000-4000-8000-000000000003'); -- PEI foreman
insert into storage.objects (bucket_id, name)
values ('job-files', 'c0000000-0000-4000-8000-000000000001/f0000000-0000-4000-8000-000000000001/abc-C-101 Utility Plan.pdf');
select tests.assert_refused($$
  insert into storage.objects (bucket_id, name)
  values ('job-files', 'c0000000-0000-4000-8000-000000000002/f0000000-0000-4000-8000-000000000004/sneaky.pdf')
$$, 'PEI foreman cannot store files in Boom''s folder');
select tests.assert_refused($$
  insert into storage.objects (bucket_id, name) values ('job-files', 'not-a-company/plan.pdf')
$$, 'files must go in a company folder');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000004'); -- PEI operator
select tests.assert_equal(
  (select count(*) from storage.objects where bucket_id = 'job-files'), 1::bigint, 'PEI crews can open PEI files');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000005'); -- Boom admin
select tests.assert_equal(
  (select count(*) from storage.objects where bucket_id = 'job-files'), 0::bigint, 'Boom cannot open PEI files');
reset role;

select tests.login_as('aa000000-0000-4000-8000-000000000001'); -- owner
select tests.assert_equal(
  (select count(*) from storage.objects where bucket_id = 'job-files'), 1::bigint, 'the owner can open every company''s files');
reset role;
