-- mindSwipe Phase 2, build-2 — make gen_public_id() extension-independent.
--
-- 0016 used pgcrypto's gen_random_bytes(), which isn't on the authenticated
-- role's search_path on every backend ("function gen_random_bytes(integer) does
-- not exist" on insert). gen_random_uuid() is core (pg_catalog) since PG13, so
-- it works everywhere with no extension/search_path dependency.
create or replace function public.gen_public_id()
returns text language sql volatile as $$
    select substr(replace(gen_random_uuid()::text, '-', ''), 1, 14);
$$;
notify pgrst, 'reload schema';
