-- =============================================================================
-- DEMO DATA for local development and testing. All people, phone numbers and
-- jobs are FAKE. Never load this into the production database, and never put
-- real employee data here.
--
-- Every demo user's password is:  gradeline-demo
--
--   owner@example.com          Owner / org admin: sees both companies
--   pei.office@example.com     PEI office (approves PEI time)
--   pei.foreman@example.com    PEI foreman (clocks in a crew)
--   pei.operator@example.com   PEI equipment operator (field)
--   boom.admin@example.com     Boom admin
--   boom.super@example.com     Boom superintendent (foreman role)
--   boom.carpenter@example.com Boom carpenter (field)
--   both@example.com           Laborer employed by BOTH PEI and Boom
-- =============================================================================

-- Fixed IDs make tests and examples readable.
-- Organization 0a…, companies c0…01 (PEI) and c0…02 (Boom), users aa…, employments e0…,
-- crews cc…, customers cb…, jobs f0…, cost codes cd…, equipment ee…

insert into public.organizations (id, name, overtime_mode) values
  ('0a000000-0000-4000-8000-000000000001', 'Demo Group (PEI + Boom)', 'per_employer');

insert into public.companies (id, organization_id, name, short_name, color, time_zone, workweek_starts_on, qb_company_name) values
  ('c0000000-0000-4000-8000-000000000001', '0a000000-0000-4000-8000-000000000001',
   'Professional Excavating, Inc.', 'PEI', '#B45309', 'America/Chicago', 0, 'Professional Excavating, Inc.'),
  ('c0000000-0000-4000-8000-000000000002', '0a000000-0000-4000-8000-000000000001',
   'Boom Construction Inc.', 'Boom', '#1D4ED8', 'America/Chicago', 0, 'Boom Construction Inc.');

-- ---------------------------------------------------------------------------
-- Demo users (Supabase auth) and their profiles
-- ---------------------------------------------------------------------------

with demo_users (id, email, full_name, phone, is_org_admin) as (
  values
    ('aa000000-0000-4000-8000-000000000001'::uuid, 'owner@example.com',          'Olivia Owner',     '605-555-0101', true),
    ('aa000000-0000-4000-8000-000000000002'::uuid, 'pei.office@example.com',     'Pat Office',       '605-555-0102', false),
    ('aa000000-0000-4000-8000-000000000003'::uuid, 'pei.foreman@example.com',    'Luis Foreman',     '605-555-0103', false),
    ('aa000000-0000-4000-8000-000000000004'::uuid, 'pei.operator@example.com',   'Sam Operator',     '605-555-0104', false),
    ('aa000000-0000-4000-8000-000000000005'::uuid, 'boom.admin@example.com',     'Bailey Admin',     '605-555-0105', false),
    ('aa000000-0000-4000-8000-000000000006'::uuid, 'boom.super@example.com',     'Riley Super',      '605-555-0106', false),
    ('aa000000-0000-4000-8000-000000000007'::uuid, 'boom.carpenter@example.com', 'Casey Carpenter',  '605-555-0107', false),
    ('aa000000-0000-4000-8000-000000000008'::uuid, 'both@example.com',           'Jordan Both',      '605-555-0108', false)
),
new_users as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  )
  select
    '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
    extensions.crypt('gradeline-demo', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', full_name), now(), now(),
    '', '', '', ''
  from demo_users
  returning id, email
),
new_identities as (
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), id, id::text,
         jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
         'email', now(), now(), now()
  from new_users
  returning user_id
)
insert into public.profiles (id, organization_id, full_name, email, phone, is_org_admin)
select d.id, '0a000000-0000-4000-8000-000000000001', d.full_name, d.email, d.phone, d.is_org_admin
from demo_users d
join new_identities i on i.user_id = d.id;

-- ---------------------------------------------------------------------------
-- Crews and employments
-- ---------------------------------------------------------------------------

insert into public.crews (id, company_id, name) values
  ('cc000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Utility Crew 1'),
  ('cc000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Residential Dig Crew'),
  ('cc000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000002', 'Framing Crew');

insert into public.employments (id, company_id, user_id, role, pay_type, labor_class, crew_id, qb_employee_name) values
  -- PEI
  ('e0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000002', 'office',  'salary', null,       null,                                   'Pat Office'),
  ('e0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000003', 'foreman', 'hourly', 'Foreman',  'cc000000-0000-4000-8000-000000000001', 'Luis Foreman'),
  ('e0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000004', 'field',   'hourly', 'Operator', 'cc000000-0000-4000-8000-000000000001', 'Sam Operator'),
  ('e0000000-0000-4000-8000-000000000081', 'c0000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000008', 'field',   'hourly', 'Laborer',  'cc000000-0000-4000-8000-000000000002', 'Jordan Both'),
  -- Boom
  ('e0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-000000000005', 'admin',   'salary', null,        null,                                   'Bailey Admin'),
  ('e0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-000000000006', 'foreman', 'salary', 'Superintendent', 'cc000000-0000-4000-8000-000000000003', 'Riley Super'),
  ('e0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-000000000007', 'field',   'hourly', 'Carpenter', 'cc000000-0000-4000-8000-000000000003', 'Casey Carpenter'),
  ('e0000000-0000-4000-8000-000000000082', 'c0000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-000000000008', 'field',   'hourly', 'Laborer',   'cc000000-0000-4000-8000-000000000003', 'Jordan Both');

-- ---------------------------------------------------------------------------
-- Customers and jobs (fictional, around Sioux Falls)
-- ---------------------------------------------------------------------------

insert into public.customers (id, company_id, name, qb_name) values
  ('cb000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Prairie View Development LLC', 'Prairie View Development LLC'),
  ('cb000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Smith Homes',                  'Smith Homes'),
  ('cb000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Boom Construction Inc.',       'Boom Construction Inc.'),
  ('cb000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000002', 'Northern Plains Logistics',    'Northern Plains Logistics'),
  ('cb000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000002', 'Alex and Morgan Jones',        'Jones, Alex and Morgan');

insert into public.jobs (id, company_id, customer_id, number, name, status, job_type, address, latitude, longitude, geofence_radius_m, qb_customer_job) values
  ('f0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'cb000000-0000-4000-8000-000000000001',
   'P-2601', 'Prairie View Subdivision Phase 2', 'active', 'commercial_site',
   'Prairie View Dr & 85th St, Sioux Falls, SD', 43.481200, -96.789400, 400,
   'Prairie View Development LLC:Prairie View Ph 2'),
  ('f0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'cb000000-0000-4000-8000-000000000002',
   'P-2602', 'Lot 14 Prairie View: house dig', 'scheduled', 'house_dig',
   '8514 S Bluestem Ave, Sioux Falls, SD', 43.479800, -96.791100, 100,
   'Smith Homes:Lot 14 Prairie View'),
  ('f0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'cb000000-0000-4000-8000-000000000003',
   'P-2603', 'Warehouse 3 site work (for Boom)', 'active', 'commercial_site',
   '4700 N Industrial Ave, Sioux Falls, SD', 43.598100, -96.716200, 300,
   'Boom Construction Inc.:Warehouse 3 Site Work'),
  ('f0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000002', 'cb000000-0000-4000-8000-000000000004',
   'B-2601', 'Warehouse 3: 60,000 sf', 'active', 'commercial_building',
   '4700 N Industrial Ave, Sioux Falls, SD', 43.598100, -96.716200, 300,
   'Northern Plains Logistics:Warehouse 3'),
  ('f0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000002', 'cb000000-0000-4000-8000-000000000005',
   'B-2602', 'Jones Residence', 'active', 'sf_home',
   '2215 E Sandstone Ln, Sioux Falls, SD', 43.512300, -96.684500, 120,
   'Jones, Alex and Morgan:Jones Residence');

insert into public.cost_codes (id, company_id, code, name, qb_service_item) values
  -- PEI
  ('cd000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', '01-100', 'Mobilization',              'Mobilization'),
  ('cd000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', '02-200', 'Excavation / Earthwork',    'Excavation'),
  ('cd000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', '02-300', 'Sanitary Sewer',            'Sewer'),
  ('cd000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', '02-400', 'Water Main & Services',     'Water'),
  ('cd000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', '02-500', 'Storm Sewer',               'Storm'),
  ('cd000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', '02-600', 'Basement Dig & Backfill',   'House Dig'),
  ('cd000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001', '09-900', 'Shop / Equipment Repair',   'Shop'),
  -- Boom
  ('cd000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000002', '01-000', 'General Conditions',        'General Conditions'),
  ('cd000000-0000-4000-8000-000000000012', 'c0000000-0000-4000-8000-000000000002', '03-000', 'Concrete',                  'Concrete'),
  ('cd000000-0000-4000-8000-000000000013', 'c0000000-0000-4000-8000-000000000002', '06-100', 'Rough Framing',             'Framing'),
  ('cd000000-0000-4000-8000-000000000014', 'c0000000-0000-4000-8000-000000000002', '06-200', 'Finish Carpentry',          'Finish Carpentry'),
  ('cd000000-0000-4000-8000-000000000015', 'c0000000-0000-4000-8000-000000000002', '01-500', 'Cleanup',                   'Cleanup');

insert into public.equipment (id, company_id, unit_number, name, equipment_type, meter_type, owned) values
  ('ee000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'EX-12', 'Excavator 350-size',     'excavator',   'hours', true),
  ('ee000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'EX-07', 'Mini excavator',         'excavator',   'hours', true),
  ('ee000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'DZ-03', 'Dozer D6-size',          'dozer',       'hours', true),
  ('ee000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'LD-05', 'Wheel loader',           'loader',      'hours', true),
  ('ee000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'TR-21', 'Tandem dump truck',      'truck',       'miles', true),
  ('ee000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', 'RL-02', 'Smooth drum roller',     'roller',      'hours', false),
  ('ee000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000002', 'TH-01', 'Telehandler',            'telehandler', 'hours', true);

-- ---------------------------------------------------------------------------
-- Sample time (week of Nov 29, 2026, Central time)
-- ---------------------------------------------------------------------------

insert into public.time_entries
  (company_id, employment_id, job_id, cost_code_id, equipment_id, clock_in, clock_out, break_minutes, status, notes)
values
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000001',
   'cd000000-0000-4000-8000-000000000003', 'ee000000-0000-4000-8000-000000000001',
   '2026-11-30 07:00-06', '2026-11-30 17:30-06', 30, 'approved', 'Sewer main, MH 4 to MH 5'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000003',
   'cd000000-0000-4000-8000-000000000002', 'ee000000-0000-4000-8000-000000000003',
   '2026-12-01 07:00-06', '2026-12-01 16:00-06', 30, 'submitted', 'Strip topsoil, building pad'),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000001',
   'cd000000-0000-4000-8000-000000000003', null,
   '2026-11-30 06:45-06', '2026-11-30 17:30-06', 30, 'approved', null),
  ('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000081', 'f0000000-0000-4000-8000-000000000002',
   'cd000000-0000-4000-8000-000000000006', null,
   '2026-12-01 07:30-06', '2026-12-01 12:00-06', 0, 'submitted', null),
  ('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000082', 'f0000000-0000-4000-8000-000000000005',
   'cd000000-0000-4000-8000-000000000015', null,
   '2026-12-01 12:30-06', '2026-12-01 17:00-06', 0, 'submitted', 'Afternoon at Boom: site cleanup'),
  ('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000007', 'f0000000-0000-4000-8000-000000000005',
   'cd000000-0000-4000-8000-000000000013', null,
   '2026-12-01 07:00-06', '2026-12-01 15:30-06', 30, 'submitted', 'Wall framing, main level');
