-- Audio in questions (docs/MEDIA.md, docs/CARDS.md), 2026-12-11.
--
-- A file lives in the private storage bucket 'media' under <owner>/<id>.<ext>;
-- its details in public.media. Text refers to it with a token, as maths and
-- code are written in text:
--
--     ![Two friends at the station](media:3f9a1c0b7d2e44)
--
-- public.question_media says which question uses which file. Triggers keep
-- it in step with the tokens in a question's text, prompts, choices and
-- solutions, and refuse a token for a file the author may not use.
--
-- Who may load a file (can_read_media): its owner; anyone who can see a
-- question that uses it; anyone, for a question in a public or unlisted set;
-- the teachers and students of a group with a task that shows it (a task holds
-- a copy of the text, so this looks for the token in the copy).
--
-- The app asks media_info() for path and length, then storage for signed URLs;
-- storage checks the same rule. Uploading: add_media() makes the row and the
-- path, then the file goes to exactly that path.
--
-- Run as supabase_admin: storage.objects belongs to supabase_storage_admin,
-- and only a superuser may add policies to it. The app's own objects are made
-- as postgres, like every other migration:
--   ssh dev1-u26 "docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres" < supabase/migrations/0034_media.sql

begin;
set local role postgres;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.media (
    id          bigint generated always as identity primary key,
    public_id   text   not null unique default public.gen_public_id(),
    tenant_id   bigint not null references public.tenant (id),
    owner_id    uuid   default auth.uid() references auth.users (id) on delete set null,
    kind        text   not null check (kind in ('audio', 'image')),
    path        text   not null unique,
    mime        text   not null,
    bytes       int    not null check (bytes > 0),
    duration_ms int    check (duration_ms is null or duration_ms >= 0),
    source      text   check (char_length(source) <= 500),
    created_at  timestamptz not null default now()
);
create index if not exists idx_media_owner on public.media (owner_id);

create table if not exists public.question_media (
    question_id bigint not null references public.question (id) on delete cascade,
    media_id    bigint not null references public.media (id),
    primary key (question_id, media_id)
);
create index if not exists idx_question_media_media on public.question_media (media_id);

-- Read through the functions below only; nothing is written directly.
alter table public.media enable row level security;
alter table public.question_media enable row level security;
drop policy if exists media_own on public.media;
create policy media_own on public.media
    for select to authenticated using (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Who may load a file
-- ---------------------------------------------------------------------------
create or replace function public.can_read_media(mid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.media m where m.id = mid and m.owner_id = auth.uid())
        or exists (
            select 1 from public.question_media qm
            where qm.media_id = mid and public.question_visible(qm.question_id))
        or exists (
            select 1 from public.question_media qm
            join public.question_set_item i on i.question_id = qm.question_id
            join public.question_set s on s.id = i.set_id
            where qm.media_id = mid
              and (s.visibility in ('public', 'unlisted') or s.owner_id = auth.uid()))
        or exists (
            select 1 from public.task t, public.media m
            where m.id = mid
              and strpos(t.content::text, '(media:' || m.public_id || ')') > 0
              and (public.teaches_group(t.group_id)
                   or (public.in_group(t.group_id) and t.starts_at <= now())));
$$;

-- The same, for a storage object name ("<owner>/<id>.<ext>").
create or replace function public.can_read_media_path(p text)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.media m where m.path = p and public.can_read_media(m.id));
$$;

-- Path, kind and length of the files the caller may load, for the ids asked.
-- Unknown or forbidden ids are left out.
create or replace function public.media_info(p_ids text[])
returns table (public_id text, path text, kind text, mime text, duration_ms int)
language sql stable security definer set search_path = '' as $$
    select m.public_id, m.path, m.kind, m.mime, m.duration_ms
    from public.media m
    where m.public_id = any (p_ids[1:200]) and public.can_read_media(m.id);
$$;

-- ---------------------------------------------------------------------------
-- Uploading
-- ---------------------------------------------------------------------------
-- Makes the row and returns {id, path}; the app then uploads the file to that
-- path (the storage policy only accepts a path with a row of one's own).
-- Pilot limits: audio only, 10 MB, 10 minutes.
create or replace function public.add_media(
    p_tenant bigint, p_kind text, p_mime text, p_bytes int, p_duration_ms int, p_ext text,
    p_source text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    pid text := public.gen_public_id();
    v_path text;
begin
    if auth.uid() is null or not public.can_author(p_tenant) then
        raise exception 'Only teachers and authors can add audio.';
    end if;
    if p_kind is distinct from 'audio' then
        raise exception 'Only audio can be added for now.';
    end if;
    if lower(coalesce(p_ext, '')) not in ('mp3', 'm4a', 'aac', 'mp4') then
        raise exception 'Use an .mp3 or .m4a file.';
    end if;
    if p_mime not in ('audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac') then
        raise exception 'Use an .mp3 or .m4a file (not %).', p_mime;
    end if;
    if p_bytes is null or p_bytes <= 0 or p_bytes > 10 * 1024 * 1024 then
        raise exception 'The file is larger than 10 MB.';
    end if;
    if p_duration_ms is not null and p_duration_ms > 10 * 60 * 1000 then
        raise exception 'The recording is longer than 10 minutes.';
    end if;
    v_path := auth.uid()::text || '/' || pid || '.' || lower(p_ext);
    insert into public.media (public_id, tenant_id, owner_id, kind, path, mime, bytes, duration_ms, source)
    values (pid, p_tenant, auth.uid(), p_kind, v_path, p_mime, p_bytes, p_duration_ms, p_source);
    return jsonb_build_object('id', pid, 'path', v_path);
end;
$$;

-- ---------------------------------------------------------------------------
-- Keeping question_media in step with the tokens
-- ---------------------------------------------------------------------------
-- Rebuilds one question's rows from the tokens in its text, prompts, choices
-- and solutions. A token must name a file that the question's owner uploaded,
-- or that the caller may already load through another question or a public
-- set (a template or a clone shares the file instead of copying it).
create or replace function public.sync_question_media(qid bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
    v_owner uuid;
    v_texts text;
    tok text;
    m public.media;
begin
    select q.owner_id, q.text into v_owner, v_texts from public.question q where q.id = qid;
    if not found then
        return;
    end if;
    select v_texts || ' ' || coalesce(string_agg(
               coalesce(p.prompt, '') || ' ' || coalesce(p.solution, '') || ' ' || p.choices::text, ' '), '')
    into v_texts
    from public.question_part p where p.question_id = qid;

    delete from public.question_media where question_id = qid;
    for tok in
        select distinct (regexp_matches(v_texts, '!\[[^\]\n]*\]\(media:([A-Za-z0-9]{6,40})\)', 'g'))[1]
    loop
        select * into m from public.media where public_id = tok;
        if not found then
            raise exception 'Unknown audio "%" in a question: upload it again.', tok;
        end if;
        if m.owner_id is distinct from v_owner and not exists (
            select 1 from public.question_media qm
            where qm.media_id = m.id and qm.question_id <> qid
              and (public.question_visible(qm.question_id)
                   or exists (
                       select 1 from public.question_set_item i
                       join public.question_set s on s.id = i.set_id
                       where i.question_id = qm.question_id and s.visibility in ('public', 'unlisted'))))
        then
            raise exception 'The audio "%" belongs to someone else.', tok;
        end if;
        insert into public.question_media (question_id, media_id) values (qid, m.id)
        on conflict do nothing;
    end loop;
end;
$$;

create or replace function public.trg_question_media()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if tg_table_name = 'question' then
        perform public.sync_question_media(new.id);
    elsif tg_op = 'DELETE' then
        perform public.sync_question_media(old.question_id);
    else
        perform public.sync_question_media(new.question_id);
        if tg_op = 'UPDATE' and old.question_id <> new.question_id then
            perform public.sync_question_media(old.question_id);
        end if;
    end if;
    return null;
end;
$$;

drop trigger if exists trg_question_media on public.question;
create trigger trg_question_media
    after insert or update of text on public.question
    for each row execute function public.trg_question_media();

drop trigger if exists trg_part_media on public.question_part;
create trigger trg_part_media
    after insert or update of prompt, solution, choices, question_id or delete on public.question_part
    for each row execute function public.trg_question_media();

grant execute on function public.media_info(text[]) to authenticated;
grant execute on function public.add_media(bigint, text, text, int, int, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: the private bucket and who may read, upload and delete
-- ---------------------------------------------------------------------------
reset role;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 10 * 1024 * 1024,
        array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac'])
on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists media_read on storage.objects;
create policy media_read on storage.objects
    for select to authenticated
    using (bucket_id = 'media' and public.can_read_media_path(name));

drop policy if exists media_upload on storage.objects;
create policy media_upload on storage.objects
    for insert to authenticated
    with check (bucket_id = 'media'
                and exists (select 1 from public.media m where m.path = name and m.owner_id = auth.uid()));

drop policy if exists media_remove on storage.objects;
create policy media_remove on storage.objects
    for delete to authenticated
    using (bucket_id = 'media'
           and exists (select 1 from public.media m where m.path = name and m.owner_id = auth.uid()));

commit;
notify pgrst, 'reload schema';
