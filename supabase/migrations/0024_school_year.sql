-- Phase 3: a class moves on to the next school year (2026-12-02).
-- Each year is its own group: "New school year" creates the next one (new id),
-- brings the teachers and the chosen students, copies the chosen lists as not
-- handed out, and archives the old group with its lists and answers as they
-- were. Nothing here assumes a school calendar: the period is a free label
-- ("2026/27", "WS 26", "Spring") and may stay empty.

alter table public.learning_group
    add column if not exists period      text check (char_length(period) <= 40),
    add column if not exists archived_at timestamptz,
    add column if not exists previous_id bigint references public.learning_group (id) on delete set null;
create index if not exists idx_group_previous on public.learning_group (previous_id);

-- A list without a start date is not handed out yet: students do not see it
-- (task_read compares starts_at <= now(), false for null) and cannot answer it.
alter table public.task alter column starts_at drop not null;

-- As in 0023; a list not handed out, or of an archived group, takes no answers.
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

-- Name and period of a group.
create or replace function public.rename_group(p_group bigint, p_name text, p_period text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    if coalesce(btrim(p_name), '') = '' then
        raise exception 'a group needs a name';
    end if;
    update public.learning_group
    set name = btrim(p_name), period = nullif(btrim(p_period), '')
    where id = p_group;
end;
$$;

-- Archive a group: it leaves "My groups", takes no more answers, keeps
-- everything. p_readable: students can still look at the lists they had
-- (shown as closed); otherwise its lists are archived and gone for them.
-- Lists not handed out yet are archived either way.
create or replace function public.archive_group(p_group bigint, p_readable boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    update public.learning_group set archived_at = now() where id = p_group and archived_at is null;
    if p_readable then
        update public.task set due_at = greatest(now(), starts_at + interval '1 second')
        where group_id = p_group and archived_at is null and starts_at <= now()
          and (due_at is null or due_at > now());
        update public.task set archived_at = now()
        where group_id = p_group and archived_at is null and (starts_at is null or starts_at > now());
    else
        update public.task set archived_at = now() where group_id = p_group and archived_at is null;
    end if;
end;
$$;

-- Back to "My groups". Its lists stay closed; each reopens with a new due date.
create or replace function public.restore_group(p_group bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    update public.learning_group set archived_at = null where id = p_group;
end;
$$;

-- The next school year of a group: a new group that continues it, with its
-- teachers, the chosen students and copies of the chosen lists (not handed
-- out, no dates, no answers). The old group is archived. Returns the new id.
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
        order by coalesce(starts_at, created_at), id
    loop
        insert into public.task (tenant_id, group_id, set_id, created_by, title, kind,
                                 starts_at, due_at, content, topics, total_points, modified)
        values (t.tenant_id, gid, t.set_id, auth.uid(), t.title, t.kind,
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

revoke execute on function public.rename_group(bigint, text, text)   from public, anon;
revoke execute on function public.archive_group(bigint, boolean)     from public, anon;
revoke execute on function public.restore_group(bigint)              from public, anon;
revoke execute on function public.new_school_year(bigint, text, text, uuid[], bigint[], boolean) from public, anon;
grant execute on function public.rename_group(bigint, text, text)    to authenticated;
grant execute on function public.archive_group(bigint, boolean)      to authenticated;
grant execute on function public.restore_group(bigint)               to authenticated;
grant execute on function public.new_school_year(bigint, text, text, uuid[], bigint[], boolean) to authenticated;

notify pgrst, 'reload schema';
