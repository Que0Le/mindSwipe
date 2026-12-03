-- Phase 3: answer types are number, text and choice (2026-12-03).
--
--   number  key {"value":"7/8","tolerance":"0.01"?}       response {"value":"0,875"}
--           the same value, however it is written
--   text    key {"accepted":["Pythagoras","Satz des Pythagoras"],"match_case":false?}
--           response {"value":"pythagoras"}
--           exactly one of the accepted answers, after trimming, joining runs
--           of spaces and storing umlauts one way; case only counts if asked
--   choice  key {"correct":["c1","c3"]}                    response {"choices":["c3","c1"]}
--           exactly the correct choices. Students always get checkboxes, so
--           the count shows only if the question says it.
--
-- 'single' and 'multiple' become 'choice'; old names still grade the same.

-- A typed answer as it is compared.
create or replace function public.norm_answer(t text, match_case boolean)
returns text language sql immutable set search_path = '' as $$
    select case when match_case then x else lower(x) end
    from (select btrim(regexp_replace(normalize(coalesce(t, ''), nfc), '[\s  ]+', ' ', 'g')) as x) n;
$$;

create or replace function public.part_correct(kind text, key jsonb, response jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
    k numeric;
    r numeric;
    tol numeric;
    mc boolean;
    v text;
begin
    if key is null or response is null then
        return false;
    end if;
    if kind = 'number' then
        k := public.parse_number(key ->> 'value');
        r := public.parse_number(response ->> 'value');
        if k is null or r is null then
            return false;
        end if;
        tol := coalesce(public.parse_number(key ->> 'tolerance'), 0);
        return abs(r - k) <= abs(tol) + 0.000000001 * greatest(1, abs(k));
    elsif kind = 'text' then
        if jsonb_typeof(key -> 'accepted') <> 'array' then
            return false;
        end if;
        mc := coalesce((key ->> 'match_case')::boolean, false);
        v := public.norm_answer(response ->> 'value', mc);
        return v <> '' and exists (
            select 1 from jsonb_array_elements_text(key -> 'accepted') x
            where public.norm_answer(x, mc) = v);
    elsif kind in ('choice', 'single', 'multiple') then
        if jsonb_typeof(response -> 'choices') <> 'array'
           or jsonb_array_length(response -> 'choices') = 0 then
            return false;
        end if;
        return public.selected_is_correct(response -> 'choices', key -> 'correct');
    end if;
    return false;
end;
$$;

create or replace function public.key_is_complete(kind text, key jsonb)
returns boolean language sql immutable set search_path = '' as $$
    select case
        when kind = 'number' then public.parse_number(key ->> 'value') is not null
        when kind = 'text' then
            jsonb_typeof(key -> 'accepted') = 'array'
            and exists (select 1 from jsonb_array_elements_text(key -> 'accepted') x
                        where public.norm_answer(x, true) <> '')
        when kind in ('choice', 'single', 'multiple') then
            jsonb_typeof(key -> 'correct') = 'array' and jsonb_array_length(key -> 'correct') > 0
        else false
    end;
$$;

-- The stored questions, keys and handed-out lists move to the new names.
-- Not a content change: no set's version moves.
alter table public.question_part drop constraint question_part_answer_type_check;
alter table public.question_part disable trigger trg_part_version;
update public.question_part set answer_type = 'choice' where answer_type in ('single', 'multiple');
alter table public.question_part enable trigger trg_part_version;
alter table public.question_part add constraint question_part_answer_type_check
    check (answer_type in ('number', 'text', 'choice'));

update public.task_key set answer_type = 'choice' where answer_type in ('single', 'multiple');
alter table public.task_key add constraint task_key_answer_type_check
    check (answer_type in ('number', 'text', 'choice'));

update public.task t
set content = jsonb_set(t.content, '{questions}', (
    select coalesce(jsonb_agg(jsonb_set(q, '{parts}', (
        select coalesce(jsonb_agg(case when p ->> 'type' in ('single', 'multiple')
                                       then jsonb_set(p, '{type}', '"choice"') else p end
                                  order by pi), '[]'::jsonb)
        from jsonb_array_elements(q -> 'parts') with ordinality pp(p, pi)
    )) order by qi), '[]'::jsonb)
    from jsonb_array_elements(t.content -> 'questions') with ordinality qq(q, qi)
))
where exists (select 1 from jsonb_array_elements(t.content -> 'questions') q,
                            jsonb_array_elements(q -> 'parts') p
              where p ->> 'type' in ('single', 'multiple'));

-- As in 0019: only choice parts show their choices.
create or replace function public.create_task(
    p_set bigint, p_group bigint, p_kind text, p_title text,
    p_starts_at timestamptz default null, p_due_at timestamptz default null
)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
    g public.learning_group;
    s public.question_set;
    tid bigint;
    v_questions jsonb := '[]'::jsonb;
    qjson jsonb;
    q record;
    pt record;
    qno int := 0;
    pno int;
    total int := 0;
    v_topics text[] := '{}';
begin
    select * into g from public.learning_group where id = p_group;
    if not found or not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    if not public.set_visible(p_set) then
        raise exception 'set not found';
    end if;
    select * into s from public.question_set where id = p_set;
    if p_kind not in ('in_class', 'homework', 'extra') then
        raise exception 'unknown task type %', p_kind;
    end if;
    if p_kind = 'homework' and p_due_at is null then
        raise exception 'homework needs a due date';
    end if;

    insert into public.task (tenant_id, group_id, set_id, created_by, title, kind,
                             starts_at, due_at, content)
    values (g.tenant_id, p_group, p_set, auth.uid(),
            coalesce(nullif(btrim(p_title), ''), s.title), p_kind,
            coalesce(p_starts_at, now()), p_due_at, '{}'::jsonb)
    returning id into tid;

    for q in
        select qq.* from public.question_set_item i
        join public.question qq on qq.id = i.question_id
        where i.set_id = p_set order by i.position
    loop
        qno := qno + 1;
        pno := 0;
        qjson := jsonb_build_object('id', q.id, 'no', qno, 'text', q.text, 'parts', '[]'::jsonb);
        if q.topic is not null then
            v_topics := v_topics || q.topic;
        end if;
        for pt in select * from public.question_part where question_id = q.id order by position loop
            pno := pno + 1;
            if not public.key_is_complete(pt.answer_type, pt.key) then
                raise exception 'question % has no answer yet', qno || chr(96 + pno);
            end if;
            qjson := jsonb_set(qjson, '{parts}', (qjson -> 'parts') || jsonb_build_object(
                'id', pt.id,
                'label', chr(96 + pno),
                'prompt', pt.prompt,
                'type', pt.answer_type,
                'points', pt.points,
                'choices', case when pt.answer_type = 'choice' then pt.choices else '[]'::jsonb end
            ));
            insert into public.task_key (task_id, part_id, question_no, label, answer_type, key, solution, points)
            values (tid, pt.id, qno, qno || chr(96 + pno), pt.answer_type, pt.key, pt.solution, pt.points);
            total := total + pt.points;
        end loop;
        if pno > 0 then
            v_questions := v_questions || qjson;
        end if;
    end loop;
    if jsonb_array_length(v_questions) = 0 then
        raise exception 'the set has no questions';
    end if;

    if s.folder is not null then
        v_topics := s.folder || v_topics;
    end if;
    update public.task
    set content = jsonb_build_object('questions', v_questions),
        topics = (select coalesce(array_agg(distinct x), '{}') from unnest(v_topics) x),
        total_points = total
    where id = tid;
    return tid;
end;
$$;

-- As in 0020, with the new type names.
create or replace function public.edit_task(p_task bigint, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
    locked_msg constant text :=
        'students have answered this list: only wording, answers, solutions and points can change';
    t public.task;
    answered boolean;
    old_parts jsonb;            -- {part id: {type, choices: [sorted choice ids]}}
    next_id bigint;             -- new questions and parts get ids above every used one
    q jsonb;
    pt jsonb;
    qno int := 0;
    pno int;
    v_questions jsonb := '[]'::jsonb;
    v_parts jsonb;
    v_keys jsonb := '[]'::jsonb;  -- one task_key row per part
    v_qid bigint;
    v_pid bigint;
    v_type text;
    v_choices jsonb;
    v_points int;
begin
    select * into t from public.task where id = p_task;
    if not found or not public.teaches_group(t.group_id) then
        raise exception 'task not found';
    end if;
    if jsonb_typeof(p -> 'questions') <> 'array' or jsonb_array_length(p -> 'questions') = 0 then
        raise exception 'the list needs at least one question';
    end if;
    if jsonb_array_length(p -> 'questions') > 200 then
        raise exception 'too many questions';
    end if;
    answered := exists (select 1 from public.task_answer a where a.task_id = p_task);

    select coalesce(jsonb_object_agg(pp ->> 'id', jsonb_build_object(
               'type', pp ->> 'type',
               'choices', (select coalesce(jsonb_agg(c ->> 'id' order by c ->> 'id'), '[]'::jsonb)
                           from jsonb_array_elements(pp -> 'choices') c))), '{}'::jsonb),
           greatest(coalesce(max((pp ->> 'id')::bigint), 0), coalesce(max((qq ->> 'id')::bigint), 0))
    into old_parts, next_id
    from jsonb_array_elements(t.content -> 'questions') qq, jsonb_array_elements(qq -> 'parts') pp;

    for q in select * from jsonb_array_elements(p -> 'questions') loop
        qno := qno + 1;
        pno := 0;
        if jsonb_typeof(q -> 'parts') <> 'array' or jsonb_array_length(q -> 'parts') = 0 then
            raise exception 'question % needs at least one part', qno;
        end if;
        v_qid := nullif(q ->> 'id', '')::bigint;
        if v_qid is null then
            next_id := next_id + 1;
            v_qid := next_id;
        end if;
        v_parts := '[]'::jsonb;

        for pt in select * from jsonb_array_elements(q -> 'parts') loop
            pno := pno + 1;
            v_type := pt ->> 'answer_type';
            if v_type is null or v_type not in ('number', 'text', 'choice') then
                raise exception 'unknown answer type %', v_type;
            end if;
            if not public.key_is_complete(v_type, pt -> 'key') then
                raise exception 'question % has no answer yet', qno || chr(96 + pno);
            end if;
            v_choices := case when v_type = 'choice' then coalesce(pt -> 'choices', '[]'::jsonb) else '[]'::jsonb end;
            if v_type = 'choice' and jsonb_array_length(v_choices) < 2 then
                raise exception 'question % needs at least two choices', qno || chr(96 + pno);
            end if;
            v_points := greatest(0, least(100, coalesce((pt ->> 'points')::int, 1)));
            v_pid := nullif(pt ->> 'id', '')::bigint;

            if answered then
                -- same part, same type, same choice ids: stored answers stay valid
                if v_pid is null
                   or old_parts #>> array[v_pid::text, 'type'] is distinct from v_type
                   or old_parts #> array[v_pid::text, 'choices'] is distinct from
                      (select coalesce(jsonb_agg(c ->> 'id' order by c ->> 'id'), '[]'::jsonb)
                       from jsonb_array_elements(v_choices) c) then
                    raise exception '%', locked_msg;
                end if;
            elsif v_pid is null or v_keys @> jsonb_build_array(jsonb_build_object('part_id', v_pid)) then
                next_id := next_id + 1;
                v_pid := next_id;
            end if;

            v_parts := v_parts || jsonb_build_object(
                'id', v_pid, 'label', chr(96 + pno),
                'prompt', left(coalesce(pt ->> 'prompt', ''), 2000),
                'type', v_type, 'points', v_points, 'choices', v_choices);
            v_keys := v_keys || jsonb_build_object(
                'part_id', v_pid, 'question_no', qno, 'label', qno || chr(96 + pno),
                'answer_type', v_type, 'key', pt -> 'key', 'points', v_points,
                'solution', nullif(left(coalesce(pt ->> 'solution', ''), 4000), ''));
        end loop;

        v_questions := v_questions || jsonb_build_object(
            'id', v_qid, 'no', qno, 'text', left(coalesce(q ->> 'text', ''), 4000), 'parts', v_parts);
    end loop;

    if answered then
        -- no part added, removed or moved
        if (select array_agg((k ->> 'part_id')::bigint order by i) from jsonb_array_elements(v_keys) with ordinality e(k, i))
           is distinct from
           (select array_agg(part_id order by question_no, label) from public.task_key where task_id = p_task) then
            raise exception '%', locked_msg;
        end if;
    else
        delete from public.task_key where task_id = p_task;
    end if;

    insert into public.task_key (task_id, part_id, question_no, label, answer_type, key, solution, points)
    select p_task, k.part_id, k.question_no, k.label, k.answer_type, k.key, k.solution, k.points
    from jsonb_to_recordset(v_keys)
         as k(part_id bigint, question_no int, label text, answer_type text, key jsonb, solution text, points int)
    on conflict (task_id, part_id) do update
    set key = excluded.key, solution = excluded.solution, points = excluded.points,
        question_no = excluded.question_no, label = excluded.label;

    update public.task
    set title = coalesce(nullif(btrim(left(p ->> 'title', 200)), ''), title),
        content = jsonb_build_object('questions', v_questions),
        total_points = (select coalesce(sum((k ->> 'points')::int), 0) from jsonb_array_elements(v_keys) k),
        modified = true
    where id = p_task;
end;
$$;

-- As in 0019; a text part shows its accepted answers.
create or replace function public.my_task_feedback(p_task bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'part_id', a.part_id,
        'response', a.response,
        'correct', public.part_correct(k.answer_type, k.key, a.response),
        'earned', coalesce(o.points,
                           case when public.part_correct(k.answer_type, k.key, a.response)
                                then k.points else 0 end),
        'points', k.points,
        'key', case k.answer_type when 'number' then k.key -> 'value'
                                  when 'text' then k.key -> 'accepted'
                                  else k.key -> 'correct' end,
        'solution', k.solution
    ) order by k.question_no, k.label), '[]'::jsonb)
    from public.task_answer a
    join public.task t on t.id = a.task_id
    join public.task_key k on k.task_id = a.task_id and k.part_id = a.part_id
    left join public.task_override o
           on o.task_id = a.task_id and o.part_id = a.part_id and o.user_id = a.user_id
    where a.task_id = p_task and a.user_id = auth.uid()
      and public.in_group(t.group_id);
$$;

-- As in 0024; a text answer may be up to 200 characters.
create or replace function public.submit_answers(p_task bigint, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    t public.task;
    a jsonb;
    pid bigint;
    k public.task_key;
    resp jsonb;
begin
    select * into t from public.task where id = p_task;
    if not found or not public.in_group(t.group_id) or t.starts_at is null or t.starts_at > now()
       or t.archived_at is not null then
        raise exception 'task not found';
    end if;
    if t.due_at is not null and now() > t.due_at + interval '2 minutes'
       or exists (select 1 from public.learning_group g where g.id = t.group_id and g.archived_at is not null) then
        raise exception 'this list is closed';
    end if;
    if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 50 then
        raise exception 'answers must be a list';
    end if;
    for a in select * from jsonb_array_elements(p_answers) loop
        pid := (a ->> 'part_id')::bigint;
        select * into k from public.task_key where task_id = p_task and part_id = pid;
        if not found then
            raise exception 'unknown part %', pid;
        end if;
        if k.answer_type in ('number', 'text') then
            resp := jsonb_build_object('value', left(coalesce(a -> 'response' ->> 'value', ''),
                                                     case when k.answer_type = 'text' then 200 else 60 end));
            if btrim(resp ->> 'value') = '' then
                continue;   -- left blank: not an answer
            end if;
        else
            if jsonb_typeof(a -> 'response' -> 'choices') <> 'array'
               or jsonb_array_length(a -> 'response' -> 'choices') = 0 then
                continue;
            end if;
            resp := jsonb_build_object('choices', a -> 'response' -> 'choices');
        end if;
        insert into public.task_answer (task_id, part_id, user_id, response)
        values (p_task, pid, auth.uid(), resp)
        on conflict (task_id, user_id, part_id) do nothing;
    end loop;
    return public.my_task_feedback(p_task);
end;
$$;

notify pgrst, 'reload schema';
