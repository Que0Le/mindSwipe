-- Phase 3: a teacher sees only their own subject's lists in a class
-- (2026-12-03). A class has a teacher per subject; until now each of them saw
-- every list of the class, with its answers. "Results from other subjects" and
-- class-head views are not part of this phase (PHASE3.md).
--
-- A handed-out list now carries the subject its teacher has in that class
-- (group_member.subject, such as "Mathe, Chemie"; a co-teacher gets the same).
-- A teacher of the class sees and changes a list they gave out, or one of their
-- subject. Students are unchanged: they see every list of their class.

alter table public.task add column if not exists subject text;

-- existing lists: the subject their teacher has in the class
update public.task t set subject = gm.subject
from public.group_member gm
where gm.group_id = t.group_id and gm.user_id = t.created_by and t.subject is null;

-- Does the caller teach this list? (Their own, or their subject in the class.)
create or replace function public.teaches_list(gid bigint, subj text, creator uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select public.teaches_group(gid) and (
        creator = auth.uid()
        or exists (select 1 from public.group_member gm
                   where gm.group_id = gid and gm.user_id = auth.uid()
                     and gm.subject is not distinct from subj)
    );
$$;

-- Keys, answers and overrides follow the list (task_key, task_answer, task_override).
create or replace function public.teaches_task(tid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.task t
                   where t.id = tid and public.teaches_list(t.group_id, t.subject, t.created_by));
$$;

drop policy if exists task_read on public.task;
create policy task_read on public.task
    for select to authenticated
    using (public.teaches_list(group_id, subject, created_by)
           or (public.in_group(group_id) and starts_at <= now() and archived_at is null));
drop policy if exists task_update on public.task;
create policy task_update on public.task
    for update to authenticated
    using (public.teaches_list(group_id, subject, created_by))
    with check (public.teaches_list(group_id, subject, created_by));
drop policy if exists task_delete on public.task;
create policy task_delete on public.task
    for delete to authenticated using (public.teaches_list(group_id, subject, created_by));

-- As in 0026, recording the subject.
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

    insert into public.task (tenant_id, group_id, set_id, created_by, subject, title, kind,
                             starts_at, due_at, content)
    values (g.tenant_id, p_group, p_set, auth.uid(),
            (select gm.subject from public.group_member gm where gm.group_id = p_group and gm.user_id = auth.uid()),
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

-- As in 0026 and 0020: only a list the caller teaches.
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
    if not found or not public.teaches_task(t.id) then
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

create or replace function public.remove_task_question(p_task bigint, p_no int)
returns void language plpgsql security definer set search_path = '' as $$
declare
    t public.task;
    n int;
begin
    select * into t from public.task where id = p_task;
    if not found or not public.teaches_task(t.id) then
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

-- As in 0024: only lists the caller teaches are copied, with their subject.
create or replace function public.new_school_year(
    p_group bigint, p_name text, p_period text,
    p_students uuid[], p_tasks bigint[], p_readable boolean
) returns bigint language plpgsql security definer set search_path = '' as $$
declare
    g public.learning_group;
    gid bigint;
    t public.task;
    nid bigint;
begin
    select * into g from public.learning_group where id = p_group;
    if not found or not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    if g.archived_at is not null then
        raise exception 'this group is archived';
    end if;
    if coalesce(btrim(p_name), '') = '' then
        raise exception 'a group needs a name';
    end if;

    insert into public.learning_group (tenant_id, kind, name, parent_id, period, previous_id)
    values (g.tenant_id, g.kind, btrim(p_name), g.parent_id, nullif(btrim(p_period), ''), g.id)
    returning id into gid;

    insert into public.group_member (group_id, user_id, role, subject)
    select gid, user_id, role, subject
    from public.group_member
    where group_id = p_group
      and (role <> 'student' or user_id = any (coalesce(p_students, '{}')));

    for t in
        select * from public.task
        where group_id = p_group and archived_at is null and id = any (coalesce(p_tasks, '{}'))
          and public.teaches_task(id)
        order by coalesce(starts_at, created_at), id
    loop
        insert into public.task (tenant_id, group_id, set_id, created_by, subject, title, kind,
                                 starts_at, due_at, content, topics, total_points, modified)
        values (t.tenant_id, gid, t.set_id, auth.uid(), t.subject, t.title, t.kind,
                null, null, t.content, t.topics, t.total_points, t.modified)
        returning id into nid;
        insert into public.task_key (task_id, part_id, question_no, label, answer_type, key, solution, points)
        select nid, part_id, question_no, label, answer_type, key, solution, points
        from public.task_key where task_id = t.id;
    end loop;

    perform public.archive_group(p_group, p_readable);
    return gid;
end;
$$;

notify pgrst, 'reload schema';
