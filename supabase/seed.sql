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
--   pei.laborer@example.com    PEI laborer on the foreman's crew
--   pei.pipelayer@example.com  PEI pipelayer on the foreman's crew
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
    ('aa000000-0000-4000-8000-000000000008'::uuid, 'both@example.com',           'Jordan Both',      '605-555-0108', false),
    ('aa000000-0000-4000-8000-000000000009'::uuid, 'pei.laborer@example.com',    'Drew Laborer',     '605-555-0109', false),
    ('aa000000-0000-4000-8000-000000000010'::uuid, 'pei.pipelayer@example.com',  'Taylor Pipelayer', '605-555-0110', false)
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
  ('e0000000-0000-4000-8000-000000000009', 'c0000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000009', 'field',   'hourly', 'Laborer',  'cc000000-0000-4000-8000-000000000001', 'Drew Laborer'),
  ('e0000000-0000-4000-8000-000000000010', 'c0000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000010', 'field',   'hourly', 'Pipelayer','cc000000-0000-4000-8000-000000000001', 'Taylor Pipelayer'),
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
   'Jones, Alex and Morgan:Jones Residence'),
  -- Every hour must land on a job, so non-job time (shop, yard, training) uses
  -- a 'Shop / Yard' job per company with the 90-xxx cost codes.
  ('f0000000-0000-4000-8000-000000000091', 'c0000000-0000-4000-8000-000000000001', null,
   'P-SHOP', 'Shop / Yard', 'active', 'overhead',
   null, null, null, 150, null),
  ('f0000000-0000-4000-8000-000000000092', 'c0000000-0000-4000-8000-000000000002', null,
   'B-SHOP', 'Shop / Yard', 'active', 'overhead',
   null, null, null, 150, null);

-- Draft cost code lists (docs/review/cost-codes-and-equipment-DRAFT.xlsx).
-- PEI's is a first draft for review; Boom's is a placeholder.
insert into public.cost_codes (id, company_id, code, name, qb_service_item) values
  ('cd000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', '01-100', 'Mobilization / move-in', 'Mobilization'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-110', 'Demobilization / move-out', 'Mobilization'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-120', 'Equipment hauling (lowboy / RGN)', 'Equipment Hauling'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-200', 'Supervision (non-production foreman time)', 'Supervision'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-300', 'Survey, layout & staking', 'Layout'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-310', 'Utility locates / 811 coordination', 'Layout'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-400', 'Traffic control', 'Traffic Control'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-500', 'Erosion control install (silt fence, wattles, inlet protection)', 'Erosion Control'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-510', 'SWPPP inspections & maintenance', 'Erosion Control'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-600', 'Dust control / water truck', 'Water Truck'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-700', 'Safety meetings & toolbox talks', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-800', 'Weather / standby on site', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-900', 'Punch list & warranty work', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '01-950', 'Extra work / T&M (change orders)', 'T&M Labor'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '02-100', 'Clearing & grubbing / tree removal', 'Site Prep'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '02-200', 'Demolition & removals (pavement, curb, structures)', 'Demolition'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '02-300', 'Topsoil strip & stockpile', 'Excavation'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '02-400', 'Dewatering', 'Dewatering'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '02-500', 'Construction entrance / rock tracking pad', 'Site Prep'),
  ('cd000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', '03-100', 'Mass excavation (cut / fill)', 'Excavation'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '03-200', 'Embankment placement & compaction', 'Excavation'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '03-300', 'Rock excavation', 'Rock Excavation'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '03-400', 'Import fill / borrow', 'Fill Material'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '03-500', 'Export / haul-off', 'Trucking'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '03-600', 'Over-excavation & subgrade correction', 'Excavation'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '03-700', 'Building pad prep', 'Excavation'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '03-800', 'Rough grading', 'Grading'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '03-900', 'Finish grading & topsoil respread', 'Grading'),
  ('cd000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', '04-100', 'Sanitary sewer main', 'Sewer'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '04-200', 'Sanitary manholes', 'Sewer'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '04-300', 'Sanitary sewer services', 'Sewer'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '04-400', 'Lift station / force main', 'Sewer'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '04-500', 'Sanitary testing (air, mandrel, televising)', 'Sewer'),
  ('cd000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', '05-100', 'Water main', 'Water'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '05-200', 'Valves & hydrants', 'Water'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '05-300', 'Water services & curb stops', 'Water'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '05-400', 'Water testing (pressure, chlorination, bac-T)', 'Water'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '05-500', 'Tap / connect to existing main', 'Water'),
  ('cd000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', '06-100', 'Storm sewer pipe', 'Storm'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '06-200', 'Storm inlets, manholes & structures', 'Storm'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '06-300', 'Culverts & flared end sections', 'Storm'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '06-400', 'Ponds / detention basins', 'Storm'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '06-500', 'Riprap & outlet protection', 'Storm'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '06-600', 'Drain tile / underdrain', 'Storm'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '07-100', 'Trenching for electric / gas / telecom', 'Utility Trenching'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '07-200', 'Conduit & duct bank', 'Utility Trenching'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '07-300', 'Directional boring', 'Boring'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '08-100', 'Street subgrade prep', 'Grading'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '08-200', 'Aggregate base (gravel)', 'Gravel'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '08-300', 'Curb & gutter backfill / grading', 'Grading'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '08-400', 'Gravel surfacing / parking lots', 'Gravel'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '08-500', 'Sidewalk / trail grading', 'Grading'),
  ('cd000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001', '09-100', 'Basement dig (house dig)', 'House Dig'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '09-200', 'Foundation backfill', 'Backfill'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '09-300', 'Water & sewer services (house)', 'Utility Install'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '09-400', 'Footing / foundation drain tile', 'Utility Install'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '09-500', 'Lot rough grade', 'Grading'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '09-600', 'Lot final grade', 'Grading'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '09-700', 'Driveway gravel / approach', 'Gravel'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '09-800', 'Septic system', 'Septic'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '10-100', 'Seeding, mulch & hydroseed', 'Restoration'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '10-200', 'Sod', 'Restoration'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '10-300', 'Landscape rock & edging', 'Restoration'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '10-400', 'Site cleanup', 'Restoration'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '11-100', 'Trucking / material hauling for others', 'Trucking'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '11-200', 'Equipment rental with operator (hourly)', 'Equipment Rental'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '11-300', 'Sewer rodding / line cleaning', 'Sewer Cleaning'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '11-400', 'Snow removal', 'Snow Removal'),
  ('cd000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001', '90-100', 'Shop: equipment maintenance & repair', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '90-200', 'Yard: material handling & cleanup', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '90-300', 'Field equipment service / fueling', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '90-400', 'Drive time between jobs', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '90-500', 'Training (non-job)', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000001', '90-600', 'Office / estimating', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-100', 'Mobilization / site setup', 'General Conditions'),
  ('cd000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000002', '01-200', 'Supervision (superintendent / lead carpenter)', 'Supervision'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-300', 'Layout & surveying', 'General Conditions'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-400', 'Temporary facilities (fence, toilets, power, enclosures)', 'General Conditions'),
  ('cd000000-0000-4000-8000-000000000015', 'c0000000-0000-4000-8000-000000000002', '01-500', 'Daily cleanup & dumpsters', 'Cleanup'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-510', 'Final cleaning', 'Cleanup'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-600', 'Safety meetings & fall protection setup', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-700', 'Winter conditions (heat, blankets, snow removal on site)', 'Winter Conditions'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-800', 'Punch list', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-900', 'Warranty work', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '01-950', 'Extra work / T&M (change orders)', 'T&M Labor'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '02-100', 'Selective demolition', 'Demolition'),
  ('cd000000-0000-4000-8000-000000000012', 'c0000000-0000-4000-8000-000000000002', '03-100', 'Footings', 'Concrete'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '03-200', 'Foundation walls', 'Concrete'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '03-300', 'Slab on grade / interior floors', 'Concrete'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '03-400', 'Exterior flatwork (walks, aprons, driveways)', 'Concrete'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '03-500', 'Rebar & mesh', 'Concrete'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '03-600', 'Precast / tilt-up erection support', 'Concrete'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '04-100', 'Block / CMU', 'Masonry'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '05-100', 'Structural steel erection', 'Steel'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '05-200', 'Pre-engineered metal building erection', 'Steel'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '05-500', 'Misc. metals (rails, bollards, lintels)', 'Steel'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '06-100', 'Floor framing', 'Framing'),
  ('cd000000-0000-4000-8000-000000000013', 'c0000000-0000-4000-8000-000000000002', '06-110', 'Wall framing', 'Framing'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '06-120', 'Roof framing / trusses', 'Framing'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '06-130', 'Sheathing', 'Framing'),
  ('cd000000-0000-4000-8000-000000000014', 'c0000000-0000-4000-8000-000000000002', '06-200', 'Finish carpentry & trim', 'Finish Carpentry'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '06-400', 'Cabinets & countertops install', 'Finish Carpentry'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '07-100', 'Waterproofing / dampproofing', 'Envelope'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '07-200', 'Insulation', 'Envelope'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '07-300', 'Roofing', 'Roofing'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '07-400', 'Siding & metal wall panels', 'Siding'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '07-600', 'Flashing & sheet metal', 'Envelope'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '07-900', 'Sealants & firestopping', 'Envelope'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '08-100', 'Doors & frames', 'Doors & Windows'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '08-300', 'Overhead doors', 'Doors & Windows'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '08-500', 'Windows', 'Doors & Windows'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '08-700', 'Door hardware', 'Doors & Windows'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '09-200', 'Drywall hang & finish', 'Drywall'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '09-300', 'Tile', 'Finishes'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '09-600', 'Flooring', 'Finishes'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '09-900', 'Painting', 'Painting'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '10-100', 'Toilet partitions & accessories', 'Specialties'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '10-200', 'Signage & misc. specialties', 'Specialties'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '20-100', 'MEP coordination & sub supervision', 'Supervision'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '31-100', 'Excavation & backfill (self-performed)', 'Sitework'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '32-100', 'Landscaping', 'Exterior'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '32-200', 'Fencing', 'Exterior'),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '90-100', 'Shop / warehouse', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '90-200', 'Equipment & tool maintenance', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '90-300', 'Drive time between jobs', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '90-400', 'Training (non-job)', null),
  (gen_random_uuid(), 'c0000000-0000-4000-8000-000000000002', '90-500', 'Office / estimating', null);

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

-- The week before (Nov 22, 2026), fully approved, ready for the payroll
-- export demo. Sam works 50 hours (10 hours of overtime). Thanksgiving off.
insert into public.time_entries
  (company_id, employment_id, job_id, cost_code_id, clock_in, clock_out, break_minutes, status, notes)
select 'c0000000-0000-4000-8000-000000000001', e.employment_id, 'f0000000-0000-4000-8000-000000000001',
       'cd000000-0000-4000-8000-000000000003',
       (d.day || ' 07:00-06')::timestamptz, (d.day || ' 07:00-06')::timestamptz + e.shift,
       30, 'approved', null
from (values
  ('e0000000-0000-4000-8000-000000000004'::uuid, interval '10 hours 30 minutes'),  -- Sam Operator
  ('e0000000-0000-4000-8000-000000000010'::uuid, interval '9 hours 30 minutes')     -- Taylor Pipelayer
) as e (employment_id, shift)
cross join (values ('2026-11-23'), ('2026-11-24'), ('2026-11-25'), ('2026-11-27'), ('2026-11-28')) as d (day)
where not (e.employment_id = 'e0000000-0000-4000-8000-000000000010' and d.day = '2026-11-28');

-- GPS stamps on the sample time, so the timesheet screen shows on-site,
-- off-site and "no GPS" examples.
update public.time_entries set
  clock_in_latitude = 43.481500, clock_in_longitude = -96.789000, clock_in_accuracy_m = 12,
  clock_out_latitude = 43.481100, clock_out_longitude = -96.789600, clock_out_accuracy_m = 15
where job_id = 'f0000000-0000-4000-8000-000000000001';           -- P-2601: on site

update public.time_entries set
  clock_in_latitude = 43.598300, clock_in_longitude = -96.716000, clock_in_accuracy_m = 10,
  clock_out_latitude = 43.597900, clock_out_longitude = -96.716400, clock_out_accuracy_m = 10
where job_id = 'f0000000-0000-4000-8000-000000000003';           -- P-2603: on site

update public.time_entries set
  clock_in_latitude = 43.481200, clock_in_longitude = -96.789400, clock_in_accuracy_m = 8,
  clock_out_latitude = 43.479800, clock_out_longitude = -96.791000, clock_out_accuracy_m = 8
where job_id = 'f0000000-0000-4000-8000-000000000002';           -- P-2602: clocked in down the street

update public.time_entries set
  clock_in_latitude = 43.512200, clock_in_longitude = -96.684600, clock_in_accuracy_m = 20,
  clock_out_latitude = 43.512400, clock_out_longitude = -96.684400, clock_out_accuracy_m = 20
where job_id = 'f0000000-0000-4000-8000-000000000005'
  and employment_id = 'e0000000-0000-4000-8000-000000000007';    -- B-2602 carpenter: on site

-- ---------------------------------------------------------------------------
-- Sample schedule
-- ---------------------------------------------------------------------------

insert into public.schedule_items (company_id, job_id, title, start_date, end_date, assigned_to, percent_complete, phase) values
  ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000002', 'House dig: Lot 14',             '2026-12-08', '2026-12-08', 'Residential Dig Crew',  0, null),
  ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000003', 'Building pad and subgrade',     '2026-11-30', '2026-12-10', null,                   40, 'Earthwork'),
  ('c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000005', 'Wall framing, main level',      '2026-11-30', '2026-12-04', 'Framing Crew',         75, 'Framing');

-- Holidays (both companies).
insert into public.company_holidays (company_id, day, name)
select c.id, h.day::date, h.name
from (values ('c0000000-0000-4000-8000-000000000001'::uuid), ('c0000000-0000-4000-8000-000000000002'::uuid)) c (id)
cross join (values
  ('2026-11-26', 'Thanksgiving'), ('2026-11-27', 'Day after Thanksgiving'),
  ('2026-12-24', 'Christmas Eve'), ('2026-12-25', 'Christmas'),
  ('2026-12-31', 'New Year''s Eve'), ('2027-01-01', 'New Year''s Day'),
  ('2027-05-31', 'Memorial Day'), ('2027-07-05', 'Independence Day (observed)'),
  ('2027-09-06', 'Labor Day')
) h (day, name);

-- P-2601: a subdivision utility job. Underground work goes on through the
-- winter; curb and paving can't start until the asphalt plants open in spring
-- ("not before" dates), so the winter work has plenty of float.
update public.jobs set schedule_start = '2026-11-23', finish_by = '2027-05-28'
where id = 'f0000000-0000-4000-8000-000000000001';

insert into public.schedule_items
  (id, company_id, job_id, sort_order, title, phase, assigned_to, duration_days, start_date,
   actual_start, actual_finish, percent_complete, optimistic_days, pessimistic_days)
values
  ('5c000000-0000-4000-8000-000000000101', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  1, 'Mobilize, silt fence, construction entrance', 'General',     'Utility Crew 1', 2, '2026-11-23', '2026-11-23', '2026-11-24', 100, null, null),
  ('5c000000-0000-4000-8000-000000000102', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  2, 'Sanitary sewer: MH 1 to MH 4',                'Underground', 'Utility Crew 1', 5, null,         '2026-11-25', '2026-12-02', 100, null, null),
  ('5c000000-0000-4000-8000-000000000103', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  3, 'Sanitary sewer: MH 4 to MH 7',                'Underground', 'Utility Crew 1', 5, null,         '2026-12-03', null,          40, 4, 8),
  ('5c000000-0000-4000-8000-000000000104', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  4, 'Water main: Bluestem Ave',                    'Underground', 'Water Crew',     6, null,         null,         null,          0, 5, 9),
  ('5c000000-0000-4000-8000-000000000105', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  5, 'Storm sewer: inlets and pipe',                'Underground', 'Utility Crew 1', 7, null,         null,         null,          0, 5, 12),
  ('5c000000-0000-4000-8000-000000000106', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  6, 'Sewer and water services to lots',            'Underground', 'Water Crew',     4, null,         null,         null,          0, 3, 6),
  ('5c000000-0000-4000-8000-000000000107', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  7, 'Testing: sewer air test, water pressure and bac-T', 'Underground', 'Utility Crew 1', 2, null,  null,         null,          0, 2, 4),
  ('5c000000-0000-4000-8000-000000000108', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  8, 'Subgrade prep and aggregate base',            'Streets',     'Grading Crew',   6, '2027-04-05', null,         null,          0, 4, 10),
  ('5c000000-0000-4000-8000-000000000109', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',  9, 'Curb and gutter (sub)',                       'Streets',     'Prairie Curb Co.', 4, null,       null,         null,          0, 3, 6),
  ('5c000000-0000-4000-8000-000000000110', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 10, 'Asphalt paving',                              'Streets',     'Paving Crew',    3, '2027-04-26', null,         null,          0, 2, 6),
  ('5c000000-0000-4000-8000-000000000111', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 11, 'Topsoil, restoration and seeding',            'Restoration', 'Grading Crew',   3, null,         null,         null,          0, 2, 5),
  ('5c000000-0000-4000-8000-000000000112', 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', 12, 'Substantial completion',                      'General',     null,             0, null,         null,         null,          0, null, null);

insert into public.schedule_links (company_id, job_id, predecessor_id, successor_id, link_type, lag_days)
select 'c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',
       ('5c000000-0000-4000-8000-000000000' || p)::uuid, ('5c000000-0000-4000-8000-000000000' || s)::uuid, t, lag
from (values
  ('101', '102', 'FS', 0), ('102', '103', 'FS', 0), ('103', '104', 'SS', 2), ('103', '105', 'FS', 0),
  ('103', '106', 'FS', 0), ('104', '106', 'FS', 0), ('105', '107', 'FS', 0), ('106', '107', 'FS', 0),
  ('107', '108', 'FS', 0), ('108', '109', 'FS', -2), ('109', '110', 'FS', 0), ('110', '111', 'FS', 0),
  ('111', '112', 'FS', 0)
) l (p, s, t, lag);

insert into public.job_lost_days (company_id, job_id, day, reason) values
  ('c0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', '2026-12-01', 'Rain: trench too wet');

-- B-2601: a warehouse for Boom, due March 5. As planned it finishes a few
-- days late (negative float), which makes it a good crashing example.
update public.jobs set schedule_start = '2026-12-14', finish_by = '2027-03-05'
where id = 'f0000000-0000-4000-8000-000000000004';

insert into public.schedule_items
  (id, company_id, job_id, sort_order, title, phase, assigned_to, duration_days, start_date, optimistic_days, pessimistic_days)
values
  ('5c000000-0000-4000-8000-000000000201', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  1, 'Footings',                          'Foundation', 'Concrete Crew',      5, '2026-12-14', 4, 7),
  ('5c000000-0000-4000-8000-000000000202', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  2, 'Frost walls',                       'Foundation', 'Concrete Crew',      6, null,         5, 9),
  ('5c000000-0000-4000-8000-000000000203', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  3, 'Underslab plumbing and electrical', 'Foundation', 'Plumbing / Electric subs', 4, null,   3, 5),
  ('5c000000-0000-4000-8000-000000000204', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  4, 'Slab on grade',                     'Foundation', 'Concrete Crew',      5, null,         4, 8),
  ('5c000000-0000-4000-8000-000000000205', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  5, 'Steel erection',                    'Structure',  'ABC Steel',          10, null,        8, 15),
  ('5c000000-0000-4000-8000-000000000206', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  6, 'Roof deck and roofing',             'Envelope',   'Roofing sub',        8, null,         7, 12),
  ('5c000000-0000-4000-8000-000000000207', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  7, 'Insulated wall panels',             'Envelope',   'Framing Crew',       9, null,         8, 12),
  ('5c000000-0000-4000-8000-000000000208', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  8, 'MEP rough-in',                      'MEP',        'Mechanical / Electric subs', 12, null, 10, 16),
  ('5c000000-0000-4000-8000-000000000209', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',  9, 'Overhead doors',                    'Envelope',   'Door sub',           3, null,         2, 4),
  ('5c000000-0000-4000-8000-000000000210', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004', 10, 'Office buildout and finishes',      'Interior',   'Framing Crew',       10, null,        8, 14),
  ('5c000000-0000-4000-8000-000000000211', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004', 11, 'Final inspections',                 'Closeout',   null,                 2, null,         1, 4),
  ('5c000000-0000-4000-8000-000000000212', 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004', 12, 'Certificate of occupancy',          'Closeout',   null,                 0, null,         null, null);

insert into public.schedule_links (company_id, job_id, predecessor_id, successor_id, link_type, lag_days)
select 'c0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000004',
       ('5c000000-0000-4000-8000-000000000' || p)::uuid, ('5c000000-0000-4000-8000-000000000' || s)::uuid, t, lag
from (values
  ('201', '202', 'FS', 0), ('202', '203', 'SS', 3), ('202', '204', 'FS', 0), ('203', '204', 'FS', 0),
  ('204', '205', 'FS', 0), ('205', '206', 'FS', 0), ('205', '207', 'SS', 5), ('206', '208', 'FS', 0),
  ('207', '209', 'FS', 0), ('208', '210', 'FS', 0), ('209', '211', 'FS', 0), ('210', '211', 'FS', 0),
  ('211', '212', 'FS', 0)
) l (p, s, t, lag);

-- What it would cost to shorten activities (fictional numbers).
insert into public.schedule_item_crash (item_id, company_id, crash_days, crash_cost_per_day)
select ('5c000000-0000-4000-8000-000000000' || i)::uuid, c::uuid, d, cost
from (values
  ('104', 'c0000000-0000-4000-8000-000000000001', 4, 1200), ('105', 'c0000000-0000-4000-8000-000000000001', 5, 1800),
  ('106', 'c0000000-0000-4000-8000-000000000001', 3, 700),  ('107', 'c0000000-0000-4000-8000-000000000001', 1, 600),
  ('108', 'c0000000-0000-4000-8000-000000000001', 4, 2500), ('109', 'c0000000-0000-4000-8000-000000000001', 3, 900),
  ('110', 'c0000000-0000-4000-8000-000000000001', 2, 3000), ('111', 'c0000000-0000-4000-8000-000000000001', 2, 800),
  ('202', 'c0000000-0000-4000-8000-000000000002', 4, 1500), ('204', 'c0000000-0000-4000-8000-000000000002', 4, 2000),
  ('205', 'c0000000-0000-4000-8000-000000000002', 7, 2500), ('206', 'c0000000-0000-4000-8000-000000000002', 6, 1800),
  ('207', 'c0000000-0000-4000-8000-000000000002', 7, 1100), ('208', 'c0000000-0000-4000-8000-000000000002', 9, 1200),
  ('210', 'c0000000-0000-4000-8000-000000000002', 7, 1000)
) x (i, c, d, cost);
