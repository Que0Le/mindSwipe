-- Phase 3: edit a handed-out exercise list (a task) for its class only.
--
-- A task is a frozen copy of a set. The teacher may change that copy:
--   * before anyone answered: everything (questions, parts, types, choices);
--   * once there are answers: wording, keys, solutions and points only, so
--     every stored answer still belongs to the same part and choice ids.
-- Keys stay in task_key; changing one regrades everybody (correctness is
-- derived on read). `modified` marks a copy that no longer matches its set.

alter table public.task add column if not exists modified boolean not null default false;

-- p: {title, questions: [{id?, text, parts: [{id?, prompt, answer_type,
--     choices, key, solution, points}]}]}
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
            if v_type is null or v_type not in ('number', 'single', 'multiple') then
                raise exception 'unknown answer type %', v_type;
            end if;
            if not public.key_is_complete(v_type, pt -> 'key') then
                raise exception 'question % has no answer yet', qno || chr(96 + pno);
            end if;
            v_choices := case when v_type = 'number' then '[]'::jsonb else coalesce(pt -> 'choices', '[]'::jsonb) end;
            if v_type <> 'number' and jsonb_array_length(v_choices) < 2 then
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

-- Take one question out of a handed-out list. Its answers go with it; the
-- questions after it move up one.
create or replace function public.remove_task_question(p_task bigint, p_no int)
returns void language plpgsql security definer set search_path = '' as $$
declare
    t public.task;
    n int;
begin
    select * into t from public.task where id = p_task;
    if not found or not public.teaches_group(t.group_id) then
        raise exception 'task not found';
    end if;
    n := jsonb_array_length(t.content -> 'questions');
    if n <= 1 then
        raise exception 'a list needs at least one question; remove the whole list instead';
    end if;
    if p_no < 1 or p_no > n then
        raise exception 'no question %', p_no;
    end if;

    delete from public.task_key where task_id = p_task and question_no = p_no;
    -- "3b" becomes "2b": every right-hand side sees the old question_no
    update public.task_key
    set question_no = question_no - 1,
        label = (question_no - 1) || substr(label, length(question_no::text) + 1)
    where task_id = p_task and question_no > p_no;

    update public.task
    set content = jsonb_build_object('questions', (
            select jsonb_agg(case when (q ->> 'no')::int > p_no
                                  then jsonb_set(q, '{no}', to_jsonb((q ->> 'no')::int - 1))
                                  else q end order by i)
            from jsonb_array_elements(t.content -> 'questions') with ordinality e(q, i)
            where (q ->> 'no')::int <> p_no)),
        total_points = (select coalesce(sum(points), 0) from public.task_key where task_id = p_task),
        modified = true
    where id = p_task;
end;
$$;

revoke execute on function public.edit_task(bigint, jsonb)            from public, anon;
revoke execute on function public.remove_task_question(bigint, int)   from public, anon;
grant execute on function public.edit_task(bigint, jsonb)             to authenticated;
grant execute on function public.remove_task_question(bigint, int)    to authenticated;
