-- Phase 3: archive a handed-out list instead of deleting it. An archived list
-- stays with its answers for the teacher, under "Archived" on the class page;
-- students no longer see it or answer it. Deleting for good stays possible.

alter table public.task add column if not exists archived_at timestamptz;
grant update (archived_at) on public.task to authenticated;

-- Students see a started, not archived task of their group; teachers all.
drop policy if exists task_read on public.task;
create policy task_read on public.task
    for select to authenticated
    using (public.teaches_group(group_id)
           or (public.in_group(group_id) and starts_at <= now() and archived_at is null));

-- As in 0019, and an archived list takes no more answers.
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

-- As in 0019, plus how many answers there are: the class page polls this to
-- see when to reload a list's answers.
create or replace view public.task_overview with (security_invoker = true) as
with parts as (
    select task_id, count(*) as parts from public.task_key group by task_id
)
select t.id as task_id,
       t.group_id,
       (select count(*) from public.group_member gm
        where gm.group_id = t.group_id and gm.role = 'student')           as students,
       coalesce(p.parts, 0)                                              as parts,
       count(r.user_id)                                                  as started,
       count(r.user_id) filter (where r.answered >= coalesce(p.parts, 0)) as finished,
       coalesce(sum(r.earned), 0)                                        as earned,
       coalesce(sum(r.possible), 0)                                      as possible,
       coalesce(sum(r.answered), 0)                                      as answers
from public.task t
left join parts p on p.task_id = t.id
left join public.task_student_result r on r.task_id = t.id
group by t.id, t.group_id, p.parts;
