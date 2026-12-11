-- Pictures in questions (docs/MEDIA.md step 3, docs/CARDS.md step 4), 2026-12-11.
--
-- The same token, storage and access rules as audio (0034):
--     ![The graph of f](media:3f9a1c0b7d2e44)
-- Pictures: JPEG, PNG or WebP, up to 2 MB (the app scales big photos down
-- before uploading). No SVG: it can carry scripts. Width and height are kept,
-- so a card can keep the space free before the picture has loaded.
--
-- Run as supabase_admin, like 0034 (the bucket's allowed types change):
--   ssh dev1-u26 "docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres" < supabase/migrations/0035_media_images.sql

begin;
set local role postgres;

alter table public.media add column if not exists width int check (width is null or width > 0);
alter table public.media add column if not exists height int check (height is null or height > 0);

-- The return type changes: drop and make again.
drop function if exists public.media_info(text[]);
create function public.media_info(p_ids text[])
returns table (public_id text, path text, kind text, mime text, duration_ms int, width int, height int)
language sql stable security definer set search_path = '' as $$
    select m.public_id, m.path, m.kind, m.mime, m.duration_ms, m.width, m.height
    from public.media m
    where m.public_id = any (p_ids[1:200]) and public.can_read_media(m.id);
$$;
grant execute on function public.media_info(text[]) to authenticated;

-- One function for both kinds; the old signature (audio only) goes.
drop function if exists public.add_media(bigint, text, text, int, int, text, text);
create function public.add_media(
    p_tenant bigint, p_kind text, p_mime text, p_bytes int, p_duration_ms int, p_ext text,
    p_source text default null, p_width int default null, p_height int default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    pid text := public.gen_public_id();
    ext text := lower(coalesce(p_ext, ''));
    v_path text;
begin
    if auth.uid() is null or not public.can_author(p_tenant) then
        raise exception 'Only teachers and authors can add audio or pictures.';
    end if;
    if p_kind = 'audio' then
        if ext not in ('mp3', 'm4a', 'aac', 'mp4')
           or p_mime not in ('audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac') then
            raise exception 'Use an .mp3 or .m4a file.';
        end if;
        if p_bytes is null or p_bytes <= 0 or p_bytes > 10 * 1024 * 1024 then
            raise exception 'The file is larger than 10 MB.';
        end if;
        if p_duration_ms is not null and p_duration_ms > 10 * 60 * 1000 then
            raise exception 'The recording is longer than 10 minutes.';
        end if;
    elsif p_kind = 'image' then
        if ext not in ('jpg', 'jpeg', 'png', 'webp')
           or p_mime not in ('image/jpeg', 'image/png', 'image/webp') then
            raise exception 'Use a .jpg, .png or .webp picture.';
        end if;
        if p_bytes is null or p_bytes <= 0 or p_bytes > 2 * 1024 * 1024 then
            raise exception 'The picture is larger than 2 MB.';
        end if;
        if p_width is not null and (p_width > 8000 or p_height > 8000) then
            raise exception 'The picture is too large.';
        end if;
    else
        raise exception 'Only audio and pictures can be added.';
    end if;
    v_path := auth.uid()::text || '/' || pid || '.' || ext;
    insert into public.media (public_id, tenant_id, owner_id, kind, path, mime, bytes, duration_ms, width, height, source)
    values (pid, p_tenant, auth.uid(), p_kind, v_path, p_mime, p_bytes,
            case when p_kind = 'audio' then p_duration_ms end,
            case when p_kind = 'image' then p_width end,
            case when p_kind = 'image' then p_height end,
            p_source);
    return jsonb_build_object('id', pid, 'path', v_path);
end;
$$;
grant execute on function public.add_media(bigint, text, text, int, int, text, text, int, int) to authenticated;

reset role;
update storage.buckets
set allowed_mime_types = array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac',
                               'image/jpeg', 'image/png', 'image/webp']
where id = 'media';

commit;
notify pgrst, 'reload schema';
