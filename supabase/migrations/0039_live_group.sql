-- Join group: practising together for one lesson (2026-12-20, docs/JOIN.md).
--
--   live_group     a teacher's group with a code; ends by itself after 90 minutes
--   live_student   who joined: a name typed for this group, and the device's
--                  account. The account never leaves the database.
--   live_task      the exercise lists started in the group; the last one is on
--   live_answer    the first answer to each part
--
-- No table is readable directly: everything goes through the functions below.
-- The teacher's functions return live_student.id, never user_id, so a teacher
-- can't learn whose account a device uses, or whether anyone is signed in.
-- Deleted after 14 days (live_cleanup, every night).
--
-- Run as supabase_admin (pg_cron needs it):
--   ssh dev1-u26 "docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres" < supabase/migrations/0039_live_group.sql

begin;

create table public.live_group (
    id           bigint generated always as identity primary key,
    teacher_id   uuid        not null references auth.users (id) on delete cascade,
    code         text        not null unique,
    joining_open boolean     not null default true,
    created_at   timestamptz not null default now(),
    ends_at      timestamptz not null default now() + interval '90 minutes'
);
create index idx_live_group_teacher on public.live_group (teacher_id, created_at desc);

create table public.live_student (
    id        bigint generated always as identity primary key,
    group_id  bigint      not null references public.live_group (id) on delete cascade,
    user_id   uuid        references auth.users (id) on delete cascade, -- null: someone else took over the device
    name      text        not null check (char_length(name) between 1 and 40),
    removed   boolean     not null default false,
    joined_at timestamptz not null default now(),
    seen_at   timestamptz not null default now(),
    unique (group_id, user_id)
);
create unique index idx_live_student_name on public.live_student (group_id, lower(name));
create index idx_live_student_user on public.live_student (user_id);

create table public.live_task (
    id         bigint generated always as identity primary key,
    group_id   bigint      not null references public.live_group (id) on delete cascade,
    set_id     bigint      not null references public.question_set (id) on delete cascade,
    started_at timestamptz not null default now()
);
create index idx_live_task_group on public.live_task (group_id, id desc);
create index idx_live_task_set on public.live_task (set_id);

create table public.live_answer (
    task_id    bigint      not null references public.live_task (id) on delete cascade,
    student_id bigint      not null references public.live_student (id) on delete cascade,
    part_id    bigint      not null references public.question_part (id) on delete cascade,
    response   jsonb       not null,
    correct    boolean     not null,
    trap       text,
    created_at timestamptz not null default clock_timestamp(),
    primary key (task_id, student_id, part_id)
);
create index idx_live_answer_student on public.live_answer (student_id);
create index idx_live_answer_part on public.live_answer (part_id);

alter table public.live_group   enable row level security;
alter table public.live_student enable row level security;
alter table public.live_task    enable row level security;
alter table public.live_answer  enable row level security;
revoke all on public.live_group, public.live_student, public.live_task, public.live_answer from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers (not callable from outside)
-- ---------------------------------------------------------------------------
-- The caller's own group, or an error. p_running: it must not have ended.
create function public.live_own(p_group bigint, p_running boolean default false)
returns public.live_group language plpgsql stable security definer set search_path = '' as $$
declare g public.live_group;
begin
    select * into g from public.live_group
    where id = p_group and teacher_id = auth.uid() and created_at > now() - interval '14 days';
    if not found then raise exception 'This live practice is not yours or no longer exists.'; end if;
    if p_running and g.ends_at <= now() then raise exception 'This live practice has ended.'; end if;
    return g;
end;
$$;

-- "  Michael   D. " → "Michael D."; refuses what isn't a name.
create function public.live_clean_name(p_name text)
returns text language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(coalesce(p_name, ''), '[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]', '', 'g');
begin
    v := regexp_replace(normalize(v, NFC), '[[:space:][:cntrl:]\u00a0]+', ' ', 'g');
    v := btrim(v);
    if char_length(v) < 2 or char_length(v) > 30 or v !~ '[^[:space:][:punct:][:digit:]]' then
        raise exception 'Type a name with 2 to 30 characters, e.g. Michael D.';
    end if;
    return v;
end;
$$;

-- The name, or with -1, -2, … when someone else in the group has it (upper and
-- lower case count as the same). The caller holds the group's row lock.
create function public.live_free_name(p_group bigint, p_name text, p_except bigint default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v text := p_name; n int := 0;
begin
    while exists (select 1 from public.live_student s
                  where s.group_id = p_group and lower(s.name) = lower(v) and s.id is distinct from p_except) loop
        n := n + 1;
        v := p_name || '-' || n;
    end loop;
    return v;
end;
$$;

create function public.live_code(p_code text)
returns text language sql immutable set search_path = '' as $$
    select regexp_replace(lower(coalesce(p_code, '')), '[^a-z0-9]', '', 'g');
$$;

-- May the caller see this list because of a running group?
create function public.live_opens(sid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.live_task t
        join public.live_group g on g.id = t.group_id
        where t.set_id = sid and g.ends_at > now()
          and exists (select 1 from public.live_student s
                      where s.group_id = g.id and s.user_id = auth.uid() and not s.removed));
$$;

-- As in 0031, plus the list a running group practises.
create or replace function public.set_practicable(sid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.question_set s
        where s.id = sid and (s.visibility in ('public', 'unlisted') or s.owner_id = auth.uid())
    ) or public.live_opens(sid);
$$;

-- As in 0038, plus the files of the list a running group practises.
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
              and (s.visibility in ('public', 'unlisted') or s.owner_id = auth.uid() or public.live_opens(s.id)))
        or exists (
            select 1 from public.task t, public.media m
            where m.id = mid
              and strpos(t.content::text, '(media:' || m.public_id || ')') > 0
              and (public.teaches_group(t.group_id)
                   or (public.in_group(t.group_id) and t.starts_at <= now())))
        or exists (
            select 1 from public.listing_media lm join public.listing l on l.id = lm.listing_id
            where lm.media_id = mid
              and ((lm.in_preview and l.status = 'live')
                   or exists (select 1 from public.licence c
                              where c.listing_id = l.id and c.holder_id = auth.uid() and c.blocked_at is null)));
$$;

-- A list as the player shows it, like practice_set() but without its access
-- check, which the callers here do themselves (a teacher may start a template,
-- which practice_set refuses). Never a key.
create function public.live_set(p_set bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
    with parts as (
        select i.position as qpos, q.id as qid, q.text,
               p.id, p.prompt, p.answer_type, p.points, p.choices,
               row_number() over (partition by q.id order by p.position, p.id) as pno
        from public.question_set_item i
        join public.question q on q.id = i.question_id
        join public.question_part p on p.question_id = q.id
        where i.set_id = p_set
          and (public.key_is_complete(p.answer_type, p.key) or public.reveal_ready(p.answer_type, p.solution))
    ), questions as (
        select qid, text, row_number() over (order by qpos, qid) as no,
               jsonb_agg(jsonb_build_object(
                   'id', id, 'label', chr(96 + pno::int), 'prompt', prompt, 'type', answer_type, 'points', points,
                   'choices', case when answer_type = 'choice' then choices else '[]'::jsonb end) order by pno) as parts,
               sum(points) as points
        from parts group by qid, text, qpos
    )
    select jsonb_build_object('id', s.id, 'title', s.title,
        'total_points', (select coalesce(sum(points), 0) from questions),
        'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', qid, 'no', no, 'text', text, 'parts', parts) order by no), '[]'::jsonb)
                      from questions))
    from public.question_set s where s.id = p_set;
$$;

-- ---------------------------------------------------------------------------
-- The teacher
-- ---------------------------------------------------------------------------
create function public.live_new()
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare gid bigint;
begin
    -- is_any_staff() would also let marketplace authors in
    if not exists (select 1 from public.membership m where m.user_id = auth.uid() and m.role in ('teacher', 'tenant_admin')) then
        raise exception 'Only teachers can start live practice.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('live_new:' || auth.uid()::text, 0));
    if (select count(*) from public.live_group where teacher_id = auth.uid() and ends_at > now()) >= 5 then
        raise exception 'You have 5 live practices open. End one first.';
    end if;
    loop
        insert into public.live_group (teacher_id, code) values (auth.uid(), public.random_code(6))
        on conflict (code) do nothing returning id into gid;
        exit when gid is not null;
    end loop;
    return gid;
end;
$$;

-- My groups of the last 14 days, newest first.
create function public.live_mine()
returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'code', g.code, 'created_at', g.created_at, 'ended', g.ends_at <= now(),
        'students', (select count(*) from public.live_student s where s.group_id = g.id and not s.removed),
        'title', (select q.title from public.live_task t join public.question_set q on q.id = t.set_id
                  where t.group_id = g.id order by t.id desc limit 1)
    ) order by g.id desc), '[]'::jsonb)
    from public.live_group g
    where g.teacher_id = auth.uid() and g.created_at > now() - interval '14 days';
$$;

-- Everything that changes during the lesson; asked for every few seconds.
create function public.live_view(p_group bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g public.live_group := public.live_own(p_group); t public.live_task;
begin
    select * into t from public.live_task where group_id = g.id order by id desc limit 1;
    return jsonb_build_object(
        'id', g.id, 'code', g.code, 'joining_open', g.joining_open, 'ends_at', g.ends_at,
        'ended', g.ends_at <= now(), 'now', now(),
        'task_id', t.id, 'task_started_at', t.started_at,
        'students', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'name', s.name, 'removed', s.removed, 'joined_at', s.joined_at,
                'active', s.user_id is not null and s.seen_at > now() - interval '60 seconds') order by s.id), '[]'::jsonb)
            from public.live_student s where s.group_id = g.id),
        'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                'student_id', a.student_id, 'part_id', a.part_id, 'response', a.response,
                'correct', a.correct, 'at', a.created_at) order by a.created_at), '[]'::jsonb)
            from public.live_answer a where a.task_id = t.id));
end;
$$;

-- The list on now, with its keys; asked for once per list.
create function public.live_view_task(p_group bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g public.live_group := public.live_own(p_group); t public.live_task;
begin
    select * into t from public.live_task where group_id = g.id order by id desc limit 1;
    if not found then return null; end if;
    return jsonb_build_object('task_id', t.id, 'set', public.live_set(t.set_id),
        'keys', (select coalesce(jsonb_object_agg(p.id, p.key), '{}'::jsonb)
                 from public.question_set_item i join public.question_part p on p.question_id = i.question_id
                 where i.set_id = t.set_id));
end;
$$;

create function public.live_start(p_group bigint, p_set bigint)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare g public.live_group := public.live_own(p_group, true); lid bigint; tid bigint;
begin
    if not public.set_visible(p_set) then raise exception 'This list is not in your library.'; end if;
    if jsonb_array_length(public.live_set(p_set) -> 'questions') = 0 then
        raise exception 'This list has no questions with an answer yet.';
    end if;
    lid := public.set_licence(p_set);
    if lid is not null and exists (select 1 from public.licence where id = lid and blocked_at is not null) then
        raise exception 'This material was removed from the marketplace and can''t be used any more.';
    end if;
    insert into public.live_task (group_id, set_id) values (g.id, p_set) returning id into tid;
    return tid;
end;
$$;

create function public.live_joining(p_group bigint, p_open boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare g public.live_group := public.live_own(p_group, true);
begin
    update public.live_group set joining_open = p_open where id = g.id;
end;
$$;

create function public.live_end(p_group bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare g public.live_group := public.live_own(p_group);
begin
    update public.live_group set ends_at = least(ends_at, now()), joining_open = false where id = g.id;
end;
$$;

-- Gives a student another name; returns the name as it is now (maybe with -1).
create function public.live_rename(p_student bigint, p_name text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare s public.live_student; v text := public.live_clean_name(p_name);
begin
    select * into s from public.live_student where id = p_student;
    perform public.live_own(s.group_id);
    perform 1 from public.live_group where id = s.group_id for update;
    v := public.live_free_name(s.group_id, v, s.id);
    update public.live_student set name = v where id = s.id;
    return v;
end;
$$;

-- Removes a student (their answers are deleted, the device stays out), or lets
-- the device back in.
create function public.live_remove(p_student bigint, p_removed boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare s public.live_student;
begin
    select * into s from public.live_student where id = p_student for update;
    perform public.live_own(s.group_id);
    update public.live_student set removed = p_removed where id = s.id;
    if p_removed then delete from public.live_answer where student_id = s.id; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The student
-- ---------------------------------------------------------------------------
-- Joins, or comes back: the same device keeps its name. Returns the name.
create function public.live_join(p_code text, p_name text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare g public.live_group; s public.live_student; v text;
begin
    if auth.uid() is null or not exists (select 1 from auth.users u where u.id = auth.uid()) then
        raise exception 'Your session has ended. Reload the page to continue.';
    end if;
    -- the lock makes two students with one name come one after the other
    select * into g from public.live_group where code = public.live_code(p_code) and ends_at > now() for update;
    if not found then raise exception 'No live practice has this code. Check it and try again.'; end if;
    select * into s from public.live_student where group_id = g.id and user_id = auth.uid();
    if found then
        if s.removed then raise exception 'The teacher took this device out of the live practice.'; end if;
        return s.name;
    end if;
    if not g.joining_open then raise exception 'Joining is closed. Ask your teacher to open it.'; end if;
    if (select count(*) from public.live_student where group_id = g.id) >= 60 then
        raise exception 'This live practice is full.';
    end if;
    v := public.live_free_name(g.id, public.live_clean_name(p_name));
    insert into public.live_student (group_id, user_id, name) values (g.id, auth.uid(), v);
    return v;
end;
$$;

-- Where this device stands in the group: asked for every few seconds. Null: not
-- in it. Also tells the teacher's list that the device is there.
create function public.live_me(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare g public.live_group; s public.live_student; t public.live_task;
begin
    select * into g from public.live_group where code = public.live_code(p_code) and created_at > now() - interval '14 days';
    if not found then return null; end if;
    select * into s from public.live_student where group_id = g.id and user_id = auth.uid();
    if not found then return null; end if;
    if s.seen_at < now() - interval '5 seconds' then
        update public.live_student set seen_at = now() where id = s.id;
    end if;
    if s.removed then return jsonb_build_object('state', 'removed', 'name', s.name, 'task_id', null); end if;
    select * into t from public.live_task where group_id = g.id order by id desc limit 1;
    return jsonb_build_object(
        'state', case when g.ends_at <= now() then 'ended' when t.id is null then 'waiting' else 'running' end,
        'name', s.name, 'task_id', t.id);
end;
$$;

-- What the player shows again after a refresh: this student's graded answers.
create function public.live_feedback(p_task bigint, p_student bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'part_id', a.part_id, 'response', a.response, 'correct', a.correct,
        'earned', case when a.correct and p.answer_type <> 'reveal' then p.points else 0 end,
        'points', case when p.answer_type = 'reveal' then 0 else p.points end,
        'key', case p.answer_type when 'number' then p.key -> 'value'
                                  when 'text' then p.key -> 'accepted'
                                  when 'reveal' then null
                                  else p.key -> 'correct' end,
        'solution', p.solution, 'trap', a.trap) order by a.created_at), '[]'::jsonb)
    from public.live_answer a join public.question_part p on p.id = a.part_id
    where a.task_id = p_task and a.student_id = p_student;
$$;

-- The caller's place in the running group of this list, or an error.
create function public.live_seat(p_task bigint)
returns public.live_student language plpgsql stable security definer set search_path = '' as $$
declare s public.live_student;
begin
    select st.* into s from public.live_task t
    join public.live_group g on g.id = t.group_id
    join public.live_student st on st.group_id = g.id
    where t.id = p_task and st.user_id = auth.uid() and not st.removed and g.ends_at > now();
    if not found then raise exception 'This live practice has ended.'; end if;
    return s;
end;
$$;

create function public.live_task_open(p_task bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.live_student := public.live_seat(p_task);
begin
    return jsonb_build_object(
        'set', (select public.live_set(t.set_id) from public.live_task t where t.id = p_task),
        'feedback', public.live_feedback(p_task, s.id));
end;
$$;

-- Grades like practice (so the answers are also in the device's own practice
-- history) and keeps the first answer per part. Returns all feedback so far.
create function public.live_submit(p_task bigint, p_answers jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.live_student := public.live_seat(p_task); sid bigint; v_new jsonb;
begin
    if jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'answers must be a list'; end if;
    -- one at a time per device: a repeated Check must not count twice
    perform 1 from public.live_student where id = s.id for update;
    select set_id into sid from public.live_task where id = p_task;
    select coalesce(jsonb_agg(a), '[]'::jsonb) into v_new from jsonb_array_elements(p_answers) a
    where not exists (select 1 from public.live_answer x
                      where x.task_id = p_task and x.student_id = s.id and x.part_id = (a ->> 'part_id')::bigint);
    insert into public.live_answer (task_id, student_id, part_id, response, correct, trap)
    select p_task, s.id, (f ->> 'part_id')::bigint, f -> 'response', (f ->> 'correct')::boolean, f ->> 'trap'
    from jsonb_array_elements(public.check_practice(sid, v_new)) f
    on conflict do nothing;
    return public.live_feedback(p_task, s.id);
end;
$$;

-- "Not you?" on a shared device: the line stays in the teacher's list, the
-- device is free for the next name. Not for a device that was taken out.
create function public.live_leave(p_code text)
returns void language sql volatile security definer set search_path = '' as $$
    update public.live_student s set user_id = null
    from public.live_group g
    where g.id = s.group_id and g.code = public.live_code(p_code) and s.user_id = auth.uid() and not s.removed;
$$;

-- ---------------------------------------------------------------------------
-- Names and answers go after 14 days
-- ---------------------------------------------------------------------------
create function public.live_cleanup()
returns void language sql volatile security definer set search_path = '' as $$
    delete from public.live_group where created_at < now() - interval '14 days';
$$;

-- Supabase grants new functions to everyone: take that back, then open what
-- the app calls.
do $$
declare f text;
begin
    for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname like 'live\_%' loop
        execute format('revoke execute on function %s from public, anon, authenticated', f);
    end loop;
end;
$$;
grant execute on function
    public.live_new(), public.live_mine(), public.live_view(bigint), public.live_view_task(bigint),
    public.live_start(bigint, bigint), public.live_joining(bigint, boolean), public.live_end(bigint),
    public.live_rename(bigint, text), public.live_remove(bigint, boolean),
    public.live_join(text, text), public.live_me(text), public.live_task_open(bigint),
    public.live_submit(bigint, jsonb), public.live_leave(text)
to authenticated;

create extension if not exists pg_cron;
select cron.schedule('live_cleanup', '17 3 * * *', 'select public.live_cleanup()');

commit;
notify pgrst, 'reload schema';
