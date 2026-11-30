-- Phase 3: the class's Members tab. Teachers and students of a group, and who
-- at the school could be added. A group always keeps at least one teacher.

-- Everyone in the group, teachers first. Only for its teachers.
create or replace function public.group_people(p_group bigint)
returns table (user_id uuid, name text, role text, username text, has_own_account boolean)
language sql stable security definer set search_path = '' as $$
    select gm.user_id,
           coalesce(m.display_name, case when gm.role = 'student' then 'Student' else 'Teacher' end),
           case when gm.role = 'student' then 'student' else 'teacher' end,
           case when u.email like '%@students.mindswipe' then split_part(u.email, '@', 1) end,
           u.email is not null and u.email not like '%@students.mindswipe'
    from public.group_member gm
    join public.learning_group g on g.id = gm.group_id
    left join public.membership m on m.user_id = gm.user_id and m.tenant_id = g.tenant_id
    left join auth.users u on u.id = gm.user_id
    where gm.group_id = p_group and public.teaches_group(p_group)
    order by gm.role = 'student', m.display_name;
$$;

-- People of the group's school who are not in it yet: students and staff.
create or replace function public.addable_people(p_group bigint)
returns table (user_id uuid, name text, role text)
language sql stable security definer set search_path = '' as $$
    select m.user_id,
           coalesce(m.display_name, 'Unnamed'),
           case when m.role = 'student' then 'student' else 'teacher' end
    from public.learning_group g
    join public.membership m on m.tenant_id = g.tenant_id
    where g.id = p_group and public.teaches_group(p_group)
      and m.role in ('student', 'teacher', 'tenant_admin')
      and not exists (select 1 from public.group_member gm where gm.group_id = g.id and gm.user_id = m.user_id)
    order by m.display_name;
$$;

-- Add someone from the school. Students join as students, staff as teachers.
create or replace function public.add_group_member(p_group bigint, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
    v_role text;
    v_subject text;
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
    -- a co-teacher teaches the same subject as the caller
    select subject into v_subject from public.group_member
    where group_id = p_group and user_id = auth.uid();
    insert into public.group_member (group_id, user_id, role, subject)
    values (p_group, p_user, v_role, case when v_role = 'teacher' then v_subject end)
    on conflict (group_id, user_id) do nothing;
end;
$$;

-- Remove someone from the group (their account and answers stay).
create or replace function public.remove_group_member(p_group bigint, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    delete from public.group_member where group_id = p_group and user_id = p_user;
end;
$$;

-- However a member is removed, the last teacher stays (unless the group itself
-- is being deleted).
create or replace function public.keep_a_teacher()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if old.role <> 'student'
       and exists (select 1 from public.learning_group where id = old.group_id)
       and not exists (select 1 from public.group_member
                       where group_id = old.group_id and role <> 'student') then
        raise exception 'a class needs at least one teacher';
    end if;
    return null;
end;
$$;
create trigger trg_keep_a_teacher after delete on public.group_member
    for each row execute function public.keep_a_teacher();

revoke execute on function public.group_people(bigint)                from public, anon;
revoke execute on function public.addable_people(bigint)              from public, anon;
revoke execute on function public.add_group_member(bigint, uuid)      from public, anon;
revoke execute on function public.remove_group_member(bigint, uuid)   from public, anon;
grant execute on function public.group_people(bigint)                 to authenticated;
grant execute on function public.addable_people(bigint)               to authenticated;
grant execute on function public.add_group_member(bigint, uuid)       to authenticated;
grant execute on function public.remove_group_member(bigint, uuid)    to authenticated;
