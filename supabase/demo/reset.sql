-- Put the app data back to the saved demo starting point.
--   npm run demo:reset
-- DESTROYS everything added or changed since the snapshot. Demo hosts only.
--
-- Dates move forward by the days since the snapshot, so "due today", assignment
-- deadlines and recent activity look the same on any day. Accounts are left
-- alone, so signed-in browsers stay signed in; reload them afterwards.
\set ON_ERROR_STOP on
begin;

-- Restore rows exactly as saved: no triggers, any table order (superuser only).
set local session_replication_role = replica;
set local timezone = 'Europe/Berlin';

do $$
declare
    t     text;
    cols  text;
    vals  text;
    shift int;
begin
    if to_regclass('demo._taken') is null then
        raise exception 'no demo snapshot: run snapshot.sql first';
    end if;
    select (now() at time zone 'Europe/Berlin')::date - on_day into shift from demo._taken;

    for t in
        select tablename from pg_tables where schemaname = 'demo' and tablename <> '_taken'
    loop
        select string_agg(quote_ident(column_name), ', ' order by ordinal_position),
               string_agg(
                   case
                       when data_type like 'timestamp%'
                           then format('%I + make_interval(days => %s)', column_name, shift)
                       when data_type = 'date' then format('%I + %s', column_name, shift)
                       else quote_ident(column_name)
                   end, ', ' order by ordinal_position)
        into cols, vals
        from information_schema.columns
        where table_schema = 'demo' and table_name = t;

        execute format('delete from public.%I', t);
        execute format('insert into public.%I (%s) overriding system value select %s from demo.%I',
                       t, cols, vals, t);
    end loop;
end $$;

commit;
\echo demo data restored: reload the browser
