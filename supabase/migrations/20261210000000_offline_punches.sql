-- =============================================================================
-- Offline punches from the phone app
-- =============================================================================
-- With no signal, the phone keeps the punch (with the phone's own time and
-- GPS stamp) and sends it once it's back online. These flags tell the office
-- which times came from the phone's clock, so they can take a second look.
-- The phone creates the row's id itself, so sending the same punch twice is
-- harmless (the second insert is refused as a duplicate).

alter table public.time_entries
  add column clock_in_offline boolean not null default false,
  add column clock_out_offline boolean not null default false;

comment on column public.time_entries.clock_in_offline is
  'Clock-in was recorded on the phone with no signal and sent later; the time is the phone''s clock.';
comment on column public.time_entries.clock_out_offline is
  'Clock-out was recorded on the phone with no signal and sent later; the time is the phone''s clock.';

-- A phone's clock can be wrong, but never by enough to punch into the future.
create function public.time_entries_no_future_punch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.can_manage_company(new.company_id) then
    if new.clock_in > now() + interval '10 minutes'
       or (new.clock_out is not null and new.clock_out > now() + interval '10 minutes') then
      raise exception 'That time is in the future. Check the phone''s date and time settings.'
        using errcode = '22007';
    end if;
  end if;
  return new;
end;
$$;

create trigger time_entries_no_future_punch
  before insert or update on public.time_entries
  for each row execute function public.time_entries_no_future_punch();
