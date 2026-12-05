-- Public sets: discovery and practice for everyone signed in (2026-12-05).
-- See docs/PUBLIC_REWORK.md (option B: the classroom's question_set becomes the
-- public model).
--
--   question_set.visibility   private (default) · unlisted (by link) · public
--                             (in Explore). No UI to change it yet: seeds set it.
--   explore_sets(q)           public sets matching every word of q in the title,
--                             description, subject, tags or question texts
--   explore_tags()            the most used tags of public sets
--   practice_set(id)          a public (or unlisted, or own) set as the player
--                             shows it: like task.content, never a key
--   check_practice(id, ...)   grades answers on the server, keeps them in
--                             practice_answer, says when a trap caught you
--
-- Practice is not a task: no dates, no "first answer counts", any number of
-- tries. Keys stay in question_part, which public visitors cannot read.

alter table public.question_set
    add column if not exists visibility text not null default 'private'
        check (visibility in ('private', 'unlisted', 'public')),
    add column if not exists published_at timestamptz;
create index if not exists idx_set_public on public.question_set (published_at desc) where visibility = 'public';

create table if not exists public.practice_answer (
    id         bigint generated always as identity primary key,
    set_id     bigint      not null references public.question_set (id) on delete cascade,
    part_id    bigint      not null references public.question_part (id) on delete cascade,
    user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
    response   jsonb       not null,
    correct    boolean     not null,
    trap       boolean     not null default false,   -- the wrong answer was the set's trap
    created_at timestamptz not null default now()
);
create index if not exists idx_practice_user_set on public.practice_answer (user_id, set_id);
create index if not exists idx_practice_set on public.practice_answer (set_id);

-- One's own practice answers; written only through check_practice().
alter table public.practice_answer enable row level security;
drop policy if exists practice_answer_own on public.practice_answer;
create policy practice_answer_own on public.practice_answer
    for select to authenticated using (user_id = auth.uid());
grant select on public.practice_answer to authenticated;

-- A set anyone may practise: public, unlisted (whoever has the link), or one's own.
create or replace function public.set_practicable(sid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.question_set s
        where s.id = sid and (s.visibility in ('public', 'unlisted') or s.owner_id = auth.uid())
    );
$$;

-- The name a set's owner goes by in the set's tenant.
create or replace function public.set_author(sid bigint)
returns text language sql stable security definer set search_path = '' as $$
    select m.display_name
    from public.question_set s
    join public.membership m on m.user_id = s.owner_id and m.tenant_id = s.tenant_id
    where s.id = sid;
$$;

-- Public sets for a search. Every word must match somewhere (title,
-- description, subject, a tag, a question or part text); case is ignored.
-- Most practised first, then the newest.
create or replace function public.explore_sets(p_query text default '', p_limit int default 40)
returns jsonb language sql stable security definer set search_path = '' as $$
    with words as (
        select '%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
        from regexp_split_to_table(btrim(coalesce(p_query, '')), '\s+') w
        where w <> ''
    ),
    hits as (
        select s.*
        from public.question_set s
        where s.visibility = 'public'
          and not exists (
              select 1 from words
              where not (
                  s.title ilike words.pat
                  or coalesce(s.description, '') ilike words.pat
                  or coalesce(s.subject, '') ilike words.pat
                  or exists (select 1 from unnest(s.tags) t where t ilike words.pat)
                  or exists (
                      select 1 from public.question_set_item i
                      join public.question q on q.id = i.question_id
                      left join public.question_part p on p.question_id = q.id
                      where i.set_id = s.id and (q.text ilike words.pat or coalesce(p.prompt, '') ilike words.pat)
                  )
              )
          )
    ),
    rows as (
        select h.*,
               (select count(*) from public.question_set_item i where i.set_id = h.id) as questions,
               (select count(distinct a.user_id) from public.practice_answer a where a.set_id = h.id) as learners,
               (select count(distinct a.part_id) from public.practice_answer a
                where a.set_id = h.id and a.user_id = auth.uid()) as mine
        from hits h
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id,
        'title', r.title,
        'description', r.description,
        'subject', r.subject,
        'tags', to_jsonb(r.tags),
        'author', public.set_author(r.id),
        'questions', r.questions,
        'learners', r.learners,
        'mine', r.mine,
        'published_at', coalesce(r.published_at, r.created_at),
        'updated_at', r.updated_at
    ) order by r.learners desc, coalesce(r.published_at, r.created_at) desc, r.id), '[]'::jsonb)
    from (select * from rows order by learners desc, coalesce(published_at, created_at) desc, id
          limit least(greatest(coalesce(p_limit, 40), 1), 100)) r;
$$;

-- The most used tags of public sets, for suggestions.
create or replace function public.explore_tags(p_limit int default 20)
returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_agg(jsonb_build_object('tag', tag, 'sets', n) order by n desc, tag), '[]'::jsonb)
    from (
        select t as tag, count(*) as n
        from public.question_set s, unnest(s.tags) t
        where s.visibility = 'public'
        group by t
        order by n desc, t
        limit least(greatest(coalesce(p_limit, 20), 1), 50)
    ) x;
$$;

-- A set as the player shows it: the same shape as task.content (question
-- id / no / text, parts with id / label / prompt / type / points / choices),
-- never a key. Parts without a complete key are left out. Null: not found.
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
            if not public.key_is_complete(pt.answer_type, pt.key) then
                continue;
            end if;
            pno := pno + 1;
            qjson := jsonb_set(qjson, '{parts}', (qjson -> 'parts') || jsonb_build_object(
                'id', pt.id,
                'label', chr(96 + pno),
                'prompt', pt.prompt,
                'type', pt.answer_type,
                'points', pt.points,
                'choices', case when pt.answer_type = 'choice' then pt.choices else '[]'::jsonb end
            ));
            total := total + pt.points;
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

-- Grade practice answers: [{part_id, response}] → feedback as my_task_feedback
-- gives it, plus 'trap': the set's note when the wrong answer was its trap
-- ('' if the trap has no note), else null. Blank answers are skipped.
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

revoke execute on function public.set_practicable(bigint)        from public, anon;
revoke execute on function public.set_author(bigint)             from public, anon;
revoke execute on function public.explore_sets(text, int)        from public, anon;
revoke execute on function public.explore_tags(int)              from public, anon;
revoke execute on function public.practice_set(bigint)           from public, anon;
revoke execute on function public.check_practice(bigint, jsonb)  from public, anon;
grant execute on function public.explore_sets(text, int)         to authenticated;
grant execute on function public.explore_tags(int)               to authenticated;
grant execute on function public.practice_set(bigint)            to authenticated;
grant execute on function public.check_practice(bigint, jsonb)   to authenticated;
