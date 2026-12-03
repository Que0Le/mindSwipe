-- Phase 3: a student's own archive of exercise lists (2026-12-03). Their home
-- should not fill up with lists that are long over.
--
--   automatically: two weeks after its due date a list is archived for the
--                  student (worked out in the app from task.due_at);
--   by hand:       ⋮ → Archive, once the due date has passed; ⋮ → Restore.
--
-- This table holds only the student's own choice; no row means "automatic".
-- archived = false keeps an otherwise auto-archived list on the home screen.
-- The teacher's view is not affected.

create table if not exists public.task_student_state (
    task_id    bigint      not null references public.task (id) on delete cascade,
    user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
    archived   boolean     not null,
    updated_at timestamptz not null default now(),
    primary key (task_id, user_id)
);
alter table public.task_student_state enable row level security;

create policy task_student_state_own on public.task_student_state
    for select to authenticated using (user_id = auth.uid());
grant select on public.task_student_state to authenticated;

-- Archive or restore one of my lists. Archiving waits for the due date.
create or replace function public.set_my_task_archived(p_task bigint, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
    t public.task;
begin
    select * into t from public.task where id = p_task;
    if not found or not public.in_group(t.group_id) then
        raise exception 'task not found';
    end if;
    if p_archived and (t.due_at is null or t.due_at > now()) then
        raise exception 'a list can be archived once its due date has passed';
    end if;
    insert into public.task_student_state (task_id, user_id, archived)
    values (p_task, auth.uid(), p_archived)
    on conflict (task_id, user_id) do update set archived = excluded.archived, updated_at = now();
end;
$$;
revoke execute on function public.set_my_task_archived(bigint, boolean) from public, anon;
grant execute on function public.set_my_task_archived(bigint, boolean) to authenticated;

notify pgrst, 'reload schema';
