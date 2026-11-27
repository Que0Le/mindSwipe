-- mindSwipe Phase 2, build-2 — opaque public id for cards (deep-link URLs).
--
-- Deep links used the integer PK (/swipe?id=N), which is enumerable (walk 1,2,3…
-- to scrape the library) and leaks row counts. Add a random, URL-safe public_id
-- that the PWA uses in links; the integer PK stays internal. Access is still
-- gated by RLS, not by id secrecy — this just stops enumeration.

create or replace function public.gen_public_id()
returns text language sql volatile as $$
    select substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=', ''), 1, 12);
$$;

alter table public.post add column if not exists public_id text;
update public.post set public_id = public.gen_public_id() where public_id is null;
alter table public.post alter column public_id set default public.gen_public_id();
alter table public.post alter column public_id set not null;
create unique index if not exists idx_post_public_id on public.post (public_id);

notify pgrst, 'reload schema';
