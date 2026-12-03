-- Test helpers, loaded before every *.test.sql file. Each test file runs in a
-- transaction that is rolled back, so nothing here (or in the tests) is kept.

create schema tests;
grant usage on schema tests to authenticated, anon;

-- Act as a signed-in user, the same way a request from the app would.
-- Undo with:  reset role;
create function tests.login_as(user_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', user_id::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

create function tests.assert_equal(actual anyelement, expected anyelement, description text)
returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAILED: % (expected %, got %)', description, expected, actual;
  end if;
  raise notice 'ok - %', description;
end;
$$;

-- Runs a statement and passes only if the database refuses it.
create function tests.assert_refused(statement text, description text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    raise notice 'ok - % (refused: %)', description, sqlerrm;
    return;
  end;
  raise exception 'FAILED: % (the statement was allowed)', description;
end;
$$;

-- Runs an UPDATE/DELETE and passes only if it changed no rows (hidden by RLS).
create function tests.assert_no_rows_changed(statement text, description text)
returns void language plpgsql as $$
declare
  changed integer;
begin
  execute statement;
  get diagnostics changed = row_count;
  if changed <> 0 then
    raise exception 'FAILED: % (% rows changed)', description, changed;
  end if;
  raise notice 'ok - %', description;
end;
$$;

grant execute on all functions in schema tests to authenticated, anon;
