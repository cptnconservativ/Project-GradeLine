-- =============================================================================
-- Clock-in details: GPS accuracy and office review notes
-- =============================================================================
-- New columns only; existing row-level security on time_entries already
-- covers them (field users can set accuracy on their own punches; the
-- time_entries_guard trigger still controls approval).

-- How accurate the phone said its GPS fix was, in meters. Used to avoid
-- flagging a fuzzy fix at the edge of a job's geofence.
alter table public.time_entries
  add column clock_in_accuracy_m numeric(7, 1) check (clock_in_accuracy_m >= 0),
  add column clock_out_accuracy_m numeric(7, 1) check (clock_out_accuracy_m >= 0);

-- Why the office rejected (or changed) an entry. Shown to the employee.
alter table public.time_entries
  add column review_note text;

comment on column public.time_entries.review_note is
  'Note from the office when rejecting or correcting an entry; shown to the employee.';
