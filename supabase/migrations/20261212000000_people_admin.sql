-- =============================================================================
-- People and logins, managed on screen
-- =============================================================================
-- Company admins add people on the web People page. Creating the login (with
-- a temporary password) happens in the admin-users server function, which
-- holds the secret key; it asks the database who may do what with the
-- functions below, called as the signed-in admin.
--
-- Rules kept here, in the database:
--   * A person can only work for companies in their own organization.
--   * Resetting someone's password or changing their name takes an admin of
--     every company they work for (or an org admin), never yourself, and only
--     an org admin can do it to another org admin.
--   * Someone with no active job at any company can't sign in. Switching
--     their last job off blocks the login; switching one back on restores it.

-- -----------------------------------------------------------------------------
-- Same organization
-- -----------------------------------------------------------------------------
create function public.employments_same_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.profiles p
    join public.companies c on c.organization_id = p.organization_id
    where p.id = new.user_id and c.id = new.company_id
  ) then
    raise exception 'That person belongs to a different organization.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger employments_same_organization
  before insert or update of user_id, company_id on public.employments
  for each row execute function public.employments_same_organization();

-- -----------------------------------------------------------------------------
-- Who may reset a person's password or edit their name and phone
-- -----------------------------------------------------------------------------
create function public.can_admin_person(p_user uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    p_user is distinct from auth.uid()
    and exists (
      select 1 from public.profiles t
      where t.id = p_user
        and t.organization_id = public.my_organization_id()
        and (not t.is_org_admin or public.is_org_admin(t.organization_id))
    )
    and (
      public.is_org_admin(public.my_organization_id())
      or (
        exists (select 1 from public.employments e where e.user_id = p_user)
        and not exists (
          select 1 from public.employments e
          where e.user_id = p_user and not public.can_admin_company(e.company_id)
        )
      )
    ),
    false);
$$;

revoke execute on function public.can_admin_person(uuid) from public, anon;
grant execute on function public.can_admin_person(uuid) to authenticated, service_role;

-- Name, phone (and the email on file) for a person you administer. The login
-- email itself is changed by the server function, which calls this too.
create function public.update_person(p_user uuid, p_full_name text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_admin_person(p_user) then
    raise exception 'Only an admin of every company this person works for can change their details.'
      using errcode = '42501';
  end if;
  if nullif(trim(p_full_name), '') is null then
    raise exception 'Enter a name.' using errcode = '22023';
  end if;
  update public.profiles
  set full_name = trim(p_full_name), phone = nullif(trim(p_phone), '')
  where id = p_user;
end;
$$;

revoke execute on function public.update_person(uuid, text, text) from public, anon;
grant execute on function public.update_person(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- No active job, no login
-- -----------------------------------------------------------------------------
-- Blocked logins get this far-off "banned until" date (the sign-in server
-- can't read 'infinity'). Bans with any other date were set some other way
-- and are left alone.
create function public.sync_login_access(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update auth.users u
  set banned_until = case
    when exists (select 1 from public.profiles p where p.id = p_user and p.is_org_admin)
      or exists (select 1 from public.employments e where e.user_id = p_user and e.active)
    then null
    else '2999-12-31 00:00:00+00'::timestamptz
  end
  where u.id = p_user
    and (u.banned_until is null or u.banned_until = '2999-12-31 00:00:00+00');
$$;

revoke execute on function public.sync_login_access(uuid) from public, anon, authenticated;

create function public.employments_sync_login()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.sync_login_access(old.user_id);
    return old;
  end if;
  perform public.sync_login_access(new.user_id);
  if tg_op = 'UPDATE' and old.user_id <> new.user_id then
    perform public.sync_login_access(old.user_id);
  end if;
  return new;
end;
$$;

create trigger employments_sync_login
  after insert or update of active, user_id or delete on public.employments
  for each row execute function public.employments_sync_login();
