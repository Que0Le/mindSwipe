-- Save the current app data as the demo starting point (replaces the last one).
--   npm run demo:snapshot
-- Demo hosts only. Copies every public table into schema "demo", which the API
-- does not expose. Accounts (schema auth) are not part of the snapshot.
\set ON_ERROR_STOP on
begin;

drop schema if exists demo cascade;
create schema demo;

do $$
declare t text;
begin
    for t in select tablename from pg_tables where schemaname = 'public' loop
        execute format('create table demo.%I as table public.%I', t, t);
    end loop;
end $$;

create table demo._taken as
    select (now() at time zone 'Europe/Berlin')::date as on_day;

commit;
\echo demo snapshot saved
