-- mindSwipe Phase 2, build-2 — a stored colour per playlist (studio picker).
alter table public.playlist add column if not exists color text;
notify pgrst, 'reload schema';
