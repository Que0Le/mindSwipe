-- Join group, second step (2026-12-20, docs/JOIN.md):
--
--   codes in capitals, without the letters that look like a digit
--   a started list is a copy: questions in live_task.content (never a key),
--     answers and solutions in live_key, under numbers of its own. The original
--     stays closed to students, and editing it changes nothing in a group
--   check together: nothing about right or wrong leaves the server until the
--     teacher checks for everyone, or the group ends
--   the class's answers, on the students' devices when the teacher shows them
--
-- Answers no longer go into the device's practice history: the parts are copies.
-- Groups, students and answers from 0039 are kept.
--
-- Run as supabase_admin, like 0039:
--   ssh dev1-u26 "docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres" < supabase/migrations/0040_live_copy.sql

begin;

drop function public.live_start(bigint, bigint);
drop function public.live_submit(bigint, jsonb);
drop function public.live_feedback(bigint, bigint);
drop function public.live_task_open(bigint);
drop function public.live_seat(bigint);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
alter table public.live_task
    drop constraint live_task_set_id_fkey,
    alter column set_id drop not null,
    add constraint live_task_set_id_fkey foreign key (set_id) references public.question_set (id) on delete set null,
    add column title        text        not null default '',
    add column content      jsonb       not null default '[]', -- the questions; never a key
    add column total_points int         not null default 0,
    add column together     boolean     not null default false, -- check for everyone at the end
    add column checked_at   timestamptz,
    add column shown        boolean     not null default false; -- students see the class's answers

create table public.live_key (
    id          bigint generated always as identity primary key, -- the part's id inside content
    task_id     bigint not null references public.live_task (id) on delete cascade,
    source_part bigint not null, -- question_part.id; not a reference, the original may go
    answer_type text   not null,
    key         jsonb  not null,
    solution    text,
    points      int    not null
);
create index idx_live_key_task on public.live_key (task_id, id);
alter table public.live_key enable row level security;
revoke all on public.live_key from anon, authenticated;

alter table public.live_answer
    drop constraint live_answer_part_id_fkey,
    add column grp    text    not null default '', -- equal answers share it: 0,5 and 1/2
    add column hidden boolean not null default false; -- the teacher keeps it off the students' devices

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- Is a wrong answer one of the key's typical mistakes (traps)? Its note ('' without
-- one), or null. A trap is a choice id, or a value written the way the key compares it.
create function public.trap_note(kind text, key jsonb, response jsonb)
returns text language sql immutable set search_path = '' as $$
    select coalesce(t ->> 'note', '')
    from jsonb_array_elements(case when jsonb_typeof(key -> 'traps') = 'array' then key -> 'traps' else '[]' end) t
    where case
        when t ? 'choice' then public.part_correct('choice',
            jsonb_build_object('correct', jsonb_build_array(t ->> 'choice')), response)
        when kind = 'number' then public.part_correct('number',
            jsonb_build_object('value', t ->> 'value'), response)
        else public.part_correct('text',
            jsonb_build_object('accepted', jsonb_build_array(t ->> 'value'),
                               'match_case', coalesce(key -> 'match_case', 'false'::jsonb)), response)
    end
    limit 1;
$$;
revoke execute on function public.trap_note(text, jsonb, jsonb) from public, anon, authenticated;

-- As in 0032, with trap_note().
create or replace function public.check_practice(p_set bigint, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    a jsonb;
    pid bigint;
    pt public.question_part;
    resp jsonb;
    ok boolean;
    note text;
    v_out jsonb := '[]'::jsonb;
begin
    -- a kept session whose account was deleted (e.g. a reset dev box)
    if auth.uid() is null or not exists (select 1 from auth.users u where u.id = auth.uid()) then
        raise exception 'Your session has ended. Reload the page to continue.';
    end if;
    if not public.set_practicable(p_set) then
        raise exception 'set not found';
    end if;
    if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 50 then
        raise exception 'answers must be a list';
    end if;
    for a in select * from jsonb_array_elements(p_answers) loop
        pid := (a ->> 'part_id')::bigint;
        select p.* into pt
        from public.question_part p
        join public.question_set_item i on i.question_id = p.question_id
        where p.id = pid and i.set_id = p_set;
        if not found then
            raise exception 'unknown part %', pid;
        end if;

        if pt.answer_type = 'reveal' then
            if not public.reveal_ready(pt.answer_type, pt.solution) then
                continue;
            end if;
            insert into public.practice_answer (set_id, part_id, user_id, response, correct, trap)
            values (p_set, pid, auth.uid(), '{}'::jsonb, true, false);
            v_out := v_out || jsonb_build_object(
                'part_id', pid, 'response', '{}'::jsonb, 'correct', true, 'earned', 0, 'points', 0,
                'key', null, 'solution', pt.solution, 'trap', null,
                'reactions', public.part_reactions(pid));
            continue;
        end if;

        if not public.key_is_complete(pt.answer_type, pt.key) then
            continue;
        end if;
        if pt.answer_type in ('number', 'text') then
            resp := jsonb_build_object('value', left(coalesce(a -> 'response' ->> 'value', ''),
                                                     case when pt.answer_type = 'text' then 200 else 60 end));
            if btrim(resp ->> 'value') = '' then
                continue;
            end if;
        else
            if jsonb_typeof(a -> 'response' -> 'choices') <> 'array'
               or jsonb_array_length(a -> 'response' -> 'choices') = 0 then
                continue;
            end if;
            resp := jsonb_build_object('choices', a -> 'response' -> 'choices');
        end if;

        ok := public.part_correct(pt.answer_type, pt.key, resp);
        note := case when not ok then public.trap_note(pt.answer_type, pt.key, resp) end;

        insert into public.practice_answer (set_id, part_id, user_id, response, correct, trap)
        values (p_set, pid, auth.uid(), resp, ok, note is not null);

        v_out := v_out || jsonb_build_object(
            'part_id', pid,
            'response', resp,
            'correct', ok,
            'earned', case when ok then pt.points else 0 end,
            'points', pt.points,
            'key', case pt.answer_type when 'number' then pt.key -> 'value'
                                       when 'text' then pt.key -> 'accepted'
                                       else pt.key -> 'correct' end,
            'solution', pt.solution,
            'trap', note
        );
    end loop;
    return v_out;
end;
$$;

-- 6 characters without 0/O, 1/I/L, 2/Z, 5/S, 8/B: read from a board.
create function public.live_random_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
    alphabet text := 'ACDEFGHJKMNPQRTUVWXY23456789';
    b bytea := extensions.gen_random_bytes(6);
    v text := '';
begin
    for i in 0 .. 5 loop
        v := v || substr(alphabet, 1 + get_byte(b, i) % length(alphabet), 1);
    end loop;
    return v;
end;
$$;

create or replace function public.live_code(p_code text)
returns text language sql immutable set search_path = '' as $$
    select regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g');
$$;

-- May results leave the server? At once, or after the check, or after the end.
create function public.live_released(t public.live_task)
returns boolean language sql stable security definer set search_path = '' as $$
    select not t.together or t.checked_at is not null
        or exists (select 1 from public.live_group g where g.id = t.group_id and g.ends_at <= now());
$$;

-- What makes two typed answers the same one.
create function public.live_grp(p_type text, p_response jsonb)
returns text language sql immutable set search_path = '' as $$
    select case p_type
        when 'number' then coalesce('n:' || trim_scale(public.parse_number(p_response ->> 'value')::numeric)::text,
                                    't:' || lower(btrim(p_response ->> 'value')))
        when 'text' then public.norm_answer(p_response ->> 'value', false)
        else '' end;
$$;

-- Copies a list into a task: keys first (they number the parts), then what
-- students see. Cards to reveal have nothing to check, so "together" leaves
-- them out; questions without a key are left out as in practice.
create function public.live_copy(p_task bigint, p_set bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_together boolean := (select together from public.live_task where id = p_task);
begin
    insert into public.live_key (task_id, source_part, answer_type, key, solution, points)
    select p_task, p.id, p.answer_type, p.key, p.solution, case when p.answer_type = 'reveal' then 0 else p.points end
    from public.question_set_item i
    join public.question_part p on p.question_id = i.question_id
    where i.set_id = p_set
      and (public.key_is_complete(p.answer_type, p.key)
           or (not v_together and public.reveal_ready(p.answer_type, p.solution)))
    order by i.position, i.question_id, p.position, p.id;
    if not found then raise exception 'This list has no questions with an answer yet.'; end if;

    update public.live_task t
    set title = s.title,
        total_points = (select sum(points) from public.live_key where task_id = p_task),
        content = (
            with parts as (
                select q.id as qid, q.text, k.id, p.prompt, k.answer_type, k.points, p.choices,
                       row_number() over (partition by q.id order by k.id) as pno
                from public.live_key k
                join public.question_part p on p.id = k.source_part
                join public.question q on q.id = p.question_id
                where k.task_id = p_task
            ), questions as (
                select text, row_number() over (order by min(id)) as no,
                       jsonb_agg(jsonb_build_object(
                           'id', id, 'label', chr(96 + pno::int), 'prompt', prompt, 'type', answer_type, 'points', points,
                           'choices', case when answer_type = 'choice' then choices else '[]'::jsonb end) order by pno) as parts
                from parts group by qid, text
            )
            select jsonb_agg(jsonb_build_object('id', no, 'no', no, 'text', text, 'parts', parts) order by no) from questions)
    from public.question_set s
    where t.id = p_task and s.id = p_set;
end;
$$;

-- What 0039 had: the codes in capitals, the started lists as copies.
update public.live_group set code = upper(code);
create temp table old_answer on commit drop as select * from public.live_answer;
delete from public.live_answer;
do $$
declare t record;
begin
    for t in select id, set_id from public.live_task loop
        perform public.live_copy(t.id, t.set_id);
    end loop;
end;
$$;
insert into public.live_answer (task_id, student_id, part_id, response, correct, trap, created_at, grp)
select o.task_id, o.student_id, k.id, o.response, o.correct, o.trap, o.created_at, public.live_grp(k.answer_type, o.response)
from old_answer o join public.live_key k on k.task_id = o.task_id and k.source_part = o.part_id;
alter table public.live_answer
    add constraint live_answer_part_id_fkey foreign key (part_id) references public.live_key (id) on delete cascade;

-- As in 0031 again: a group no longer opens the original list.
create or replace function public.set_practicable(sid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.question_set s
        where s.id = sid and (s.visibility in ('public', 'unlisted') or s.owner_id = auth.uid())
    );
$$;

-- Files: as in 0038, plus those in a group's copy; in its solutions once they are out.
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
                   or (public.in_group(t.group_id) and t.starts_at <= now())))
        or exists (
            select 1 from public.listing_media lm join public.listing l on l.id = lm.listing_id
            where lm.media_id = mid
              and ((lm.in_preview and l.status = 'live')
                   or exists (select 1 from public.licence c
                              where c.listing_id = l.id and c.holder_id = auth.uid() and c.blocked_at is null)))
        or exists (
            select 1 from public.live_student s
            join public.live_task t on t.group_id = s.group_id
            join public.media m on m.id = mid
            where s.user_id = auth.uid() and not s.removed
              and (strpos(t.content::text, '(media:' || m.public_id || ')') > 0
                   or (public.live_released(t) and exists (
                       select 1 from public.live_key k
                       where k.task_id = t.id and strpos(k.solution, '(media:' || m.public_id || ')') > 0))));
$$;
drop function public.live_opens(bigint);

-- ---------------------------------------------------------------------------
-- The teacher
-- ---------------------------------------------------------------------------
create or replace function public.live_new()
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
        insert into public.live_group (teacher_id, code) values (auth.uid(), public.live_random_code())
        on conflict (code) do nothing returning id into gid;
        exit when gid is not null;
    end loop;
    return gid;
end;
$$;

create or replace function public.live_mine()
returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'code', g.code, 'created_at', g.created_at, 'ended', g.ends_at <= now(),
        'students', (select count(*) from public.live_student s where s.group_id = g.id and not s.removed),
        'title', (select t.title from public.live_task t where t.group_id = g.id order by t.id desc limit 1)
    ) order by g.id desc), '[]'::jsonb)
    from public.live_group g
    where g.teacher_id = auth.uid() and g.created_at > now() - interval '14 days';
$$;

create or replace function public.live_view(p_group bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g public.live_group := public.live_own(p_group); t public.live_task;
begin
    select * into t from public.live_task where group_id = g.id order by id desc limit 1;
    return jsonb_build_object(
        'id', g.id, 'code', g.code, 'joining_open', g.joining_open, 'ends_at', g.ends_at,
        'ended', g.ends_at <= now(), 'now', now(),
        'task_id', t.id, 'task_started_at', t.started_at,
        'together', coalesce(t.together, false), 'released', t.id is not null and public.live_released(t),
        'shown', coalesce(t.shown, false),
        'students', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'name', s.name, 'removed', s.removed, 'joined_at', s.joined_at,
                'active', s.user_id is not null and s.seen_at > now() - interval '60 seconds') order by s.id), '[]'::jsonb)
            from public.live_student s where s.group_id = g.id),
        'answers', (select coalesce(jsonb_agg(jsonb_build_object(
                'student_id', a.student_id, 'part_id', a.part_id, 'response', a.response,
                'correct', a.correct, 'hidden', a.hidden, 'at', a.created_at) order by a.created_at), '[]'::jsonb)
            from public.live_answer a where a.task_id = t.id));
end;
$$;

create or replace function public.live_view_task(p_group bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g public.live_group := public.live_own(p_group); t public.live_task;
begin
    select * into t from public.live_task where group_id = g.id order by id desc limit 1;
    if not found then return null; end if;
    return jsonb_build_object(
        'set', jsonb_build_object('title', t.title, 'total_points', t.total_points, 'questions', t.content),
        'keys', (select jsonb_object_agg(k.id, k.key) from public.live_key k where k.task_id = t.id));
end;
$$;

create function public.live_start(p_group bigint, p_set bigint, p_together boolean)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare g public.live_group := public.live_own(p_group, true); lid bigint; tid bigint;
begin
    if not public.set_visible(p_set) then raise exception 'This list is not in your library.'; end if;
    lid := public.set_licence(p_set);
    if lid is not null and exists (select 1 from public.licence where id = lid and blocked_at is not null) then
        raise exception 'This material was removed from the marketplace and can''t be used any more.';
    end if;
    insert into public.live_task (group_id, set_id, together) values (g.id, p_set, p_together) returning id into tid;
    perform public.live_copy(tid, p_set);
    return tid;
end;
$$;

-- The caller's own list in a group, or an error.
create function public.live_own_task(p_task bigint)
returns public.live_task language plpgsql stable security definer set search_path = '' as $$
declare t public.live_task;
begin
    select * into t from public.live_task where id = p_task;
    perform public.live_own(t.group_id);
    return t;
end;
$$;

-- Check for everyone: answers lock, results go out.
create function public.live_check(p_task bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare t public.live_task := public.live_own_task(p_task);
begin
    update public.live_task set checked_at = now() where id = t.id and checked_at is null;
end;
$$;

-- Shows the class's answers on the students' devices, or stops.
create function public.live_show(p_task bigint, p_shown boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare t public.live_task := public.live_own_task(p_task);
begin
    update public.live_task set shown = p_shown where id = t.id;
end;
$$;

-- Keeps a typed answer, and all equal to it, off the students' devices.
create function public.live_hide(p_part bigint, p_student bigint, p_hidden boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare a public.live_answer;
begin
    select * into a from public.live_answer where part_id = p_part and student_id = p_student;
    perform public.live_own_task(a.task_id);
    update public.live_answer set hidden = p_hidden where part_id = a.part_id and grp = a.grp;
end;
$$;

-- ---------------------------------------------------------------------------
-- The student
-- ---------------------------------------------------------------------------
create or replace function public.live_me(p_code text)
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
    if s.removed then
        return jsonb_build_object('state', 'removed', 'name', s.name, 'task_id', null, 'released', false, 'shown', false);
    end if;
    select * into t from public.live_task where group_id = g.id order by id desc limit 1;
    return jsonb_build_object(
        'state', case when g.ends_at <= now() then 'ended' when t.id is null then 'waiting' else 'running' end,
        'name', s.name, 'task_id', t.id,
        'released', t.id is not null and public.live_released(t), 'shown', coalesce(t.shown, false));
end;
$$;

-- The caller's place in the group of this list, or an error. After the end
-- they may still read; p_running: they want to answer.
create function public.live_seat(p_task bigint, p_running boolean default false)
returns public.live_student language plpgsql stable security definer set search_path = '' as $$
declare s public.live_student;
begin
    select st.* into s from public.live_task t
    join public.live_group g on g.id = t.group_id
    join public.live_student st on st.group_id = g.id
    where t.id = p_task and st.user_id = auth.uid() and not st.removed
      and g.created_at > now() - interval '14 days' and (g.ends_at > now() or not p_running);
    if not found then raise exception 'This live practice has ended.'; end if;
    return s;
end;
$$;

-- A student's answers. Until results are out only what they sent: no verdict,
-- no key, no solution. After "check for everyone" also the parts left blank.
create function public.live_state(t public.live_task, p_student bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
    select case when public.live_released(t) then
        jsonb_build_object('released', true, 'submitted', '[]'::jsonb, 'feedback', (
            select coalesce(jsonb_agg(jsonb_build_object(
                'part_id', k.id, 'response', coalesce(a.response, '{}'::jsonb), 'blank', a.part_id is null,
                'correct', coalesce(a.correct, false), 'earned', case when a.correct then k.points else 0 end, 'points', k.points,
                'key', case k.answer_type when 'number' then k.key -> 'value'
                                          when 'text' then k.key -> 'accepted'
                                          when 'reveal' then null
                                          else k.key -> 'correct' end,
                'solution', k.solution, 'trap', a.trap) order by a.created_at nulls last), '[]'::jsonb)
            from public.live_key k
            left join public.live_answer a on a.part_id = k.id and a.student_id = p_student
            where k.task_id = t.id and (t.together or a.part_id is not null)))
    else
        jsonb_build_object('released', false, 'feedback', '[]'::jsonb, 'submitted', (
            select coalesce(jsonb_agg(jsonb_build_object('part_id', a.part_id, 'response', a.response)), '[]'::jsonb)
            from public.live_answer a where a.task_id = t.id and a.student_id = p_student))
    end;
$$;

create function public.live_task_open(p_task bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.live_student := public.live_seat(p_task); t public.live_task;
begin
    select * into t from public.live_task where id = p_task;
    return public.live_state(t, s.id) || jsonb_build_object(
        'together', t.together,
        'set', jsonb_build_object('title', t.title, 'total_points', t.total_points, 'questions', t.content));
end;
$$;

-- Stores answers. At once: the first one to each part counts. Together: the
-- last one before the check. Returns live_state().
create function public.live_submit(p_task bigint, p_answers jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    s public.live_student := public.live_seat(p_task, true);
    t public.live_task;
    k public.live_key;
    a jsonb;
    resp jsonb;
    ok boolean;
    note text;
    v_grp text;
begin
    -- the teacher's check waits for answers on their way in, and the other way round
    select * into t from public.live_task where id = p_task for share;
    if t.together and public.live_released(t) then
        raise exception 'Your teacher has checked the answers. They can''t be changed any more.';
    end if;
    if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers) > 50 then
        raise exception 'answers must be a list';
    end if;
    for a in select * from jsonb_array_elements(p_answers) loop
        select * into k from public.live_key where id = (a ->> 'part_id')::bigint and task_id = t.id;
        if not found then raise exception 'unknown part %', a ->> 'part_id'; end if;

        note := null;
        if k.answer_type = 'reveal' then
            resp := '{}';
            ok := true;
        else
            if k.answer_type = 'choice' then
                resp := jsonb_build_object('choices', a -> 'response' -> 'choices');
                if jsonb_typeof(resp -> 'choices') is distinct from 'array' then continue; end if;
                if jsonb_array_length(resp -> 'choices') not between 1 and 50 then continue; end if;
            else
                resp := jsonb_build_object('value', left(coalesce(a -> 'response' ->> 'value', ''),
                                                         case when k.answer_type = 'text' then 200 else 60 end));
                if btrim(resp ->> 'value') = '' then continue; end if;
            end if;
            ok := public.part_correct(k.answer_type, k.key, resp);
            if not ok then note := public.trap_note(k.answer_type, k.key, resp); end if;
        end if;

        v_grp := public.live_grp(k.answer_type, resp);
        insert into public.live_answer as x (task_id, student_id, part_id, response, correct, trap, grp, hidden)
        values (t.id, s.id, k.id, resp, ok, note, v_grp,
                exists (select 1 from public.live_answer h where h.part_id = k.id and h.grp = v_grp and h.hidden))
        on conflict (task_id, student_id, part_id) do update
            set response = excluded.response, correct = excluded.correct, trap = excluded.trap,
                grp = excluded.grp, hidden = excluded.hidden, created_at = excluded.created_at
            where t.together;
    end loop;
    return public.live_state(t, s.id);
end;
$$;

-- The class's answers per part, when the teacher shows them: after the check,
-- or (check at once) only for parts this student has answered. From 5 answers
-- on, so nobody can tell who wrote what; typed answers given once, and those
-- the teacher hid, are only counted.
create function public.live_stats(p_task bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.live_student := public.live_seat(p_task); t public.live_task; n int;
begin
    select * into t from public.live_task where id = p_task;
    if not t.shown or not public.live_released(t) then return '[]'; end if;
    select count(*) into n from public.live_student where group_id = t.group_id and not removed;
    return (
        select coalesce(jsonb_agg(case when c.answered < 5 then jsonb_build_object('part_id', k.id, 'few', true)
            else jsonb_build_object('part_id', k.id, 'few', false, 'answered', c.answered, 'students', n, 'right', c.n_right,
                'choices', (select coalesce(jsonb_object_agg(x.id, x.n), '{}'::jsonb) from (
                    select ch.id, count(*) as n
                    from public.live_answer a, jsonb_array_elements_text(a.response -> 'choices') ch(id)
                    where a.part_id = k.id and k.answer_type = 'choice' group by ch.id) x),
                'wrong', (select coalesce(jsonb_agg(jsonb_build_object('text', x.text, 'count', x.n) order by x.n desc, x.text), '[]'::jsonb) from (
                    select mode() within group (order by btrim(a.response ->> 'value')) as text, count(*) as n
                    from public.live_answer a
                    where a.part_id = k.id and k.answer_type <> 'choice' and not a.correct
                    group by a.grp having count(*) >= 2 and not bool_or(a.hidden)) x))
            end order by k.id), '[]'::jsonb)
        from public.live_key k
        cross join lateral (select count(*) as answered, count(*) filter (where a.correct) as n_right
                            from public.live_answer a where a.part_id = k.id) c
        where k.task_id = t.id and k.answer_type <> 'reveal'
          and (t.together or exists (select 1 from public.live_answer a where a.part_id = k.id and a.student_id = s.id)));
end;
$$;

drop function public.live_set(bigint);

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
    public.live_start(bigint, bigint, boolean), public.live_check(bigint), public.live_show(bigint, boolean),
    public.live_hide(bigint, bigint, boolean), public.live_joining(bigint, boolean), public.live_end(bigint),
    public.live_rename(bigint, text), public.live_remove(bigint, boolean),
    public.live_join(text, text), public.live_me(text), public.live_task_open(bigint),
    public.live_submit(bigint, jsonb), public.live_stats(bigint), public.live_leave(text)
to authenticated;

commit;
notify pgrst, 'reload schema';
