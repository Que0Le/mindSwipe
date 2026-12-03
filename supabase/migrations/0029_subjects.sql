-- Phase 3: subjects (2026-12-03). A teacher can teach several subjects in a
-- class (Frau Weber: Mathe and Chemie in 9A), and a list is about one subject,
-- so her class page and her exercise lists can be switched by subject.
--
--   group_member.subjects   the subjects a teacher has in a class (was one
--                           text, "Mathe, Chemie"); each teacher sets their own
--   question_set.subject    a list's subject (the folder stays its topic)
--   task.subject            one subject, from the list when it is handed out
--
-- A teacher sees a class's list if they gave it out or its subject is one of
-- theirs there (as in 0028, now per subject).

-- "Mathe, Chemie" -> {Mathe,Chemie}: trimmed, no empties, each once, at most 10.
create or replace function public.subject_list(t text)
returns text[] language sql immutable set search_path = '' as $$
    select coalesce(array_agg(x order by first), '{}')
    from (select left(btrim(x), 60) as x, min(i) as first
          from unnest(string_to_array(coalesce(t, ''), ',')) with ordinality u(x, i)
          where btrim(x) <> ''
          group by left(btrim(x), 60)
          order by min(i)
          limit 10) d;
$$;

alter table public.group_member add column if not exists subjects text[] not null default '{}';
update public.group_member set subjects = public.subject_list(subject) where subject is not null;

alter table public.question_set add column if not exists subject text check (char_length(subject) <= 60);
grant update (subject) on public.question_set to authenticated;

-- A list's subject: its folder if that is one of its owner's subjects, else
-- the owner's only subject anywhere.
update public.question_set s set subject = coalesce(
    (select s.folder where exists (select 1 from public.group_member gm
                                   where gm.user_id = s.owner_id and s.folder = any (gm.subjects))),
    (select min(x) from public.group_member gm, unnest(gm.subjects) x
     where gm.user_id = s.owner_id having count(distinct x) = 1))
where s.subject is null and s.owner_id is not null;

-- A handed-out list with several subjects ("Mathe, Chemie", from 0028): its
-- list's subject, if the teacher has it there.
update public.task t set subject = (
    select s.subject from public.question_set s
    where s.id = t.set_id and s.subject = any (public.subject_list(t.subject)))
where t.subject like '%,%';

alter table public.group_member drop column subject;

-- Does the caller teach this list? Their own, or one of their subjects here.
create or replace function public.teaches_list(gid bigint, subj text, creator uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select public.teaches_group(gid) and (
        creator = auth.uid()
        or exists (select 1 from public.group_member gm
                   where gm.group_id = gid and gm.user_id = auth.uid()
                     and (subj = any (gm.subjects) or (subj is null and cardinality(gm.subjects) = 0)))
    );
$$;

-- A teacher sets their own subjects in a class (class menu, "Name, period and subjects").
create or replace function public.set_my_subjects(p_group bigint, p_subjects text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    update public.group_member
    set subjects = public.subject_list(array_to_string(coalesce(p_subjects, '{}'), ','))
    where group_id = p_group and user_id = auth.uid();
end;
$$;
revoke execute on function public.set_my_subjects(bigint, text[]) from public, anon;
grant execute on function public.set_my_subjects(bigint, text[]) to authenticated;

-- As in 0019: the creator's subjects, from "Mathe, Chemie".
create or replace function public.create_group(p_tenant bigint, p_name text, p_kind text, p_subject text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
    gid bigint;
begin
    if not public.is_staff(p_tenant) then
        raise exception 'only teachers can create groups';
    end if;
    if coalesce(btrim(p_name), '') = '' then
        raise exception 'a group needs a name';
    end if;
    insert into public.learning_group (tenant_id, kind, name)
    values (p_tenant, coalesce(nullif(btrim(p_kind), ''), 'class'), btrim(p_name))
    returning id into gid;
    insert into public.group_member (group_id, user_id, role, subjects)
    values (gid, auth.uid(), 'teacher', public.subject_list(p_subject));
    return gid;
end;
$$;

-- As in 0021: a co-teacher starts with the caller's subjects.
create or replace function public.add_group_member(p_group bigint, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
    v_role text;
    v_subjects text[];
begin
    if not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    select case when m.role = 'student' then 'student' else 'teacher' end into v_role
    from public.membership m join public.learning_group g on g.tenant_id = m.tenant_id
    where g.id = p_group and m.user_id = p_user and m.role in ('student', 'teacher', 'tenant_admin');
    if v_role is null then
        raise exception 'not at this school';
    end if;
    -- a co-teacher teaches the caller's subjects (each changes their own later)
    select subjects into v_subjects from public.group_member
    where group_id = p_group and user_id = auth.uid();
    insert into public.group_member (group_id, user_id, role, subjects)
    values (p_group, p_user, v_role, case when v_role = 'teacher' then coalesce(v_subjects, '{}') else '{}' end)
    on conflict (group_id, user_id) do nothing;
end;
$$;

-- As in 0028, with subjects.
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

    insert into public.group_member (group_id, user_id, role, subjects)
    select gid, user_id, role, subjects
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
            -- the list's subject; without one, the caller's subject if they have just one here
            coalesce(s.subject,
                     (select gm.subjects[1] from public.group_member gm
                      where gm.group_id = p_group and gm.user_id = auth.uid() and cardinality(gm.subjects) = 1)),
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

-- As in 0027, with the list's subject.
create or replace function public.save_set(p jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
    sid bigint := (p ->> 'id')::bigint;
    tid bigint;
    q jsonb;
    pt jsonb;
    qid bigint;
    pid bigint;
    qpos int := 0;
    ppos int;
    keep_q bigint[] := '{}';
    keep_p bigint[];
    v_tags text[] := public.clean_tags(p -> 'tags');
begin
    if sid is null then
        insert into public.question_set (tenant_id, owner_id, title, folder, description, tags, subject)
        values ((p ->> 'tenant_id')::bigint, auth.uid(), btrim(p ->> 'title'),
                nullif(btrim(p ->> 'folder'), ''), nullif(btrim(p ->> 'description'), ''), v_tags,
                nullif(left(btrim(p ->> 'subject'), 60), ''))
        returning id, tenant_id into sid, tid;
    else
        update public.question_set
        set title = btrim(p ->> 'title'),
            folder = nullif(btrim(p ->> 'folder'), ''),
            description = nullif(btrim(p ->> 'description'), ''),
            tags = v_tags,
            subject = nullif(left(btrim(p ->> 'subject'), 60), ''),
            updated_at = now()
        where id = sid and owner_id = auth.uid()
        returning tenant_id into tid;
        if tid is null then
            raise exception 'set not found';
        end if;
    end if;

    for q in select * from jsonb_array_elements(coalesce(p -> 'questions', '[]'::jsonb)) loop
        qpos := qpos + 1;
        if jsonb_array_length(coalesce(q -> 'parts', '[]'::jsonb)) = 0 then
            raise exception 'question % has no parts', qpos;
        end if;
        qid := (q ->> 'id')::bigint;
        if qid is not null and exists (
            select 1 from public.question_set_item i
            where i.set_id = sid and i.question_id = qid
        ) then
            update public.question
            set text = coalesce(q ->> 'text', ''), topic = nullif(btrim(q ->> 'topic'), '')
            where id = qid;
        else
            insert into public.question (tenant_id, owner_id, text, topic)
            values (tid, auth.uid(), coalesce(q ->> 'text', ''), nullif(btrim(q ->> 'topic'), ''))
            returning id into qid;
        end if;
        keep_q := keep_q || qid;

        keep_p := '{}';
        ppos := 0;
        for pt in select * from jsonb_array_elements(q -> 'parts') loop
            ppos := ppos + 1;
            pid := (pt ->> 'id')::bigint;
            if pid is not null then
                update public.question_part
                set position = ppos,
                    prompt = coalesce(pt ->> 'prompt', ''),
                    answer_type = coalesce(pt ->> 'answer_type', 'number'),
                    choices = coalesce(pt -> 'choices', '[]'::jsonb),
                    key = coalesce(pt -> 'key', '{}'::jsonb),
                    solution = nullif(btrim(pt ->> 'solution'), ''),
                    points = coalesce((pt ->> 'points')::int, 1)
                where id = pid and question_id = qid
                returning id into pid;
            end if;
            if pid is null then
                insert into public.question_part
                    (question_id, position, prompt, answer_type, choices, key, solution, points)
                values (qid, ppos, coalesce(pt ->> 'prompt', ''),
                        coalesce(pt ->> 'answer_type', 'number'),
                        coalesce(pt -> 'choices', '[]'::jsonb),
                        coalesce(pt -> 'key', '{}'::jsonb),
                        nullif(btrim(pt ->> 'solution'), ''),
                        coalesce((pt ->> 'points')::int, 1))
                returning id into pid;
            end if;
            keep_p := keep_p || pid;
        end loop;
        delete from public.question_part where question_id = qid and not (id = any (keep_p));
    end loop;

    -- Questions dropped from the set go away (sets don't share questions).
    delete from public.question
    where id in (select question_id from public.question_set_item where set_id = sid)
      and not (id = any (keep_q))
      and owner_id = auth.uid();

    delete from public.question_set_item where set_id = sid;
    insert into public.question_set_item (set_id, question_id, position)
    select sid, x.question_id, x.pos::int
    from unnest(keep_q) with ordinality as x(question_id, pos);
    return sid;
end;
$$;

create or replace function public.clone_set(p_set bigint, p_tenant bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
    src public.question_set;
    new_id bigint;
begin
    select * into src from public.question_set where id = p_set;
    if not found then
        raise exception 'set not found';
    end if;
    insert into public.question_set
        (tenant_id, owner_id, folder, title, description, tags, subject, cloned_from, cloned_version)
    values (p_tenant, auth.uid(), src.folder, src.title, src.description, src.tags, src.subject,
            case when src.pack_id is not null then src.id end,
            case when src.pack_id is not null then src.version end)
    returning id into new_id;
    perform public.copy_set_items(src.id, new_id, p_tenant);
    return new_id;
end;
$$;

notify pgrst, 'reload schema';
