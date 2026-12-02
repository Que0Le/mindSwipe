-- Phase 3: a list with a due date takes no answers after it. Two minutes of
-- grace for an answer sent right at the deadline on a slow connection. Lists
-- without a due date (in class, extra) stay open until archived. The teacher
-- reopens a list by moving its due date later (already allowed by 0019).

-- As in 0022, and a list past its due date takes no more answers.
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
    if not found or not public.in_group(t.group_id) or t.starts_at > now()
       or t.archived_at is not null then
        raise exception 'task not found';
    end if;
    if t.due_at is not null and now() > t.due_at + interval '2 minutes' then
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
        if k.answer_type = 'number' then
            resp := jsonb_build_object('value', left(coalesce(a -> 'response' ->> 'value', ''), 60));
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
