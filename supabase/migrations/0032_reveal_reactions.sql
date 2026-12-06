-- Reveal cards and reactions (2026-12-06).
--
--   answer_type 'reveal'   a part with nothing to answer: the question text is
--                          the setup, the solution is what a tap reveals (a
--                          punchline, a fact). No key, no points, never wrong.
--   part_reaction          one reaction per learner and part: groan · lol · heard
--   react_part(...)        set or clear one's reaction; returns the counts
--
-- Practice only: key_is_complete() stays false for 'reveal', so handing a set
-- out as a class task leaves reveal parts out, as it does unfinished ones.
-- Like a key, the solution stays on the server until the learner reveals it.

alter table public.question_part drop constraint question_part_answer_type_check;
alter table public.question_part add constraint question_part_answer_type_check
    check (answer_type in ('number', 'text', 'choice', 'reveal'));

create table if not exists public.part_reaction (
    user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
    part_id    bigint      not null references public.question_part (id) on delete cascade,
    set_id     bigint      not null references public.question_set (id) on delete cascade,
    kind       text        not null check (kind in ('groan', 'lol', 'heard')),
    created_at timestamptz not null default now(),
    primary key (user_id, part_id)
);
create index if not exists idx_reaction_part on public.part_reaction (part_id);

-- One's own reactions; written only through react_part().
alter table public.part_reaction enable row level security;
drop policy if exists part_reaction_own on public.part_reaction;
create policy part_reaction_own on public.part_reaction
    for select to authenticated using (user_id = auth.uid());
grant select on public.part_reaction to authenticated;

-- A reveal part the player can show: it has something to reveal.
create or replace function public.reveal_ready(kind text, solution text)
returns boolean language sql immutable set search_path = '' as $$
    select kind = 'reveal' and coalesce(btrim(solution), '') <> '';
$$;

-- How everyone reacted to a part, and the caller's own reaction.
create or replace function public.part_reactions(pid bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
    select jsonb_build_object(
        'groan', count(*) filter (where kind = 'groan'),
        'lol',   count(*) filter (where kind = 'lol'),
        'heard', count(*) filter (where kind = 'heard'),
        'mine',  max(kind) filter (where user_id = auth.uid())
    )
    from public.part_reaction where part_id = pid;
$$;

-- Set (or with null, clear) one's reaction to a part of a set one may practise.
create or replace function public.react_part(p_set bigint, p_part bigint, p_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null or not exists (select 1 from auth.users u where u.id = auth.uid()) then
        raise exception 'Your session has ended. Reload the page to continue.';
    end if;
    if not public.set_practicable(p_set) or not exists (
        select 1 from public.question_part p
        join public.question_set_item i on i.question_id = p.question_id
        where p.id = p_part and i.set_id = p_set
    ) then
        raise exception 'set not found';
    end if;
    if p_kind is null then
        delete from public.part_reaction where user_id = auth.uid() and part_id = p_part;
    elsif p_kind in ('groan', 'lol', 'heard') then
        insert into public.part_reaction (user_id, part_id, set_id, kind)
        values (auth.uid(), p_part, p_set, p_kind)
        on conflict (user_id, part_id) do update set kind = excluded.kind, created_at = now();
    else
        raise exception 'unknown reaction %', p_kind;
    end if;
    return public.part_reactions(p_part);
end;
$$;

-- practice_set() as in 0031, plus reveal parts (0 points, nothing to answer).
create or replace function public.practice_set(p_set bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    s public.question_set;
    v_questions jsonb := '[]'::jsonb;
    qjson jsonb;
    q record;
    pt record;
    qno int := 0;
    pno int;
    total int := 0;
    rev boolean;
begin
    if not public.set_practicable(p_set) then
        return null;
    end if;
    select * into s from public.question_set where id = p_set;
    for q in
        select qq.* from public.question_set_item i
        join public.question qq on qq.id = i.question_id
        where i.set_id = p_set order by i.position
    loop
        pno := 0;
        qjson := jsonb_build_object('id', q.id, 'no', qno + 1, 'text', q.text, 'parts', '[]'::jsonb);
        for pt in select * from public.question_part where question_id = q.id order by position loop
            rev := public.reveal_ready(pt.answer_type, pt.solution);
            if not rev and not public.key_is_complete(pt.answer_type, pt.key) then
                continue;
            end if;
            pno := pno + 1;
            qjson := jsonb_set(qjson, '{parts}', (qjson -> 'parts') || jsonb_build_object(
                'id', pt.id,
                'label', chr(96 + pno),
                'prompt', pt.prompt,
                'type', pt.answer_type,
                'points', case when rev then 0 else pt.points end,
                'choices', case when pt.answer_type = 'choice' then pt.choices else '[]'::jsonb end
            ));
            total := total + case when rev then 0 else pt.points end;
        end loop;
        if pno > 0 then
            qno := qno + 1;
            v_questions := v_questions || qjson;
        end if;
    end loop;
    return jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'description', s.description,
        'subject', s.subject,
        'tags', to_jsonb(s.tags),
        'author', public.set_author(s.id),
        'total_points', total,
        'questions', v_questions
    );
end;
$$;

-- check_practice() as in 0031, plus reveal parts: any response reveals; the
-- feedback carries the solution and the reactions so far.
create or replace function public.check_practice(p_set bigint, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    a jsonb;
    pid bigint;
    pt public.question_part;
    resp jsonb;
    ok boolean;
    note text;
    fell boolean;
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
        note := null;
        fell := false;
        if not ok and jsonb_typeof(pt.key -> 'traps') = 'array' then
            -- a trap is a choice id, or a value written the way the key compares it
            select coalesce(t ->> 'note', '') into note
            from jsonb_array_elements(pt.key -> 'traps') t
            where case
                when t ? 'choice' then public.part_correct('choice',
                    jsonb_build_object('correct', jsonb_build_array(t ->> 'choice')), resp)
                when pt.answer_type = 'number' then public.part_correct('number',
                    jsonb_build_object('value', t ->> 'value'), resp)
                else public.part_correct('text',
                    jsonb_build_object('accepted', jsonb_build_array(t ->> 'value'),
                                       'match_case', coalesce(pt.key -> 'match_case', 'false'::jsonb)), resp)
            end
            limit 1;
            fell := found;
        end if;

        insert into public.practice_answer (set_id, part_id, user_id, response, correct, trap)
        values (p_set, pid, auth.uid(), resp, ok, fell);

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
            'trap', case when fell then to_jsonb(note) else 'null'::jsonb end
        );
    end loop;
    return v_out;
end;
$$;

revoke execute on function public.part_reactions(bigint)             from public, anon;
revoke execute on function public.react_part(bigint, bigint, text)   from public, anon;
grant execute on function public.react_part(bigint, bigint, text)    to authenticated;
