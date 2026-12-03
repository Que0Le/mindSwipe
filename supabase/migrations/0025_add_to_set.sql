-- Phase 3: questions picked in Exercise lists go to the end of a list I own
-- (2026-12-03). Each is copied, as in set_from_questions(), so the list stays
-- mine to edit. Returns how many were added.
create or replace function public.add_to_set(p_set bigint, p_questions bigint[])
returns int language plpgsql security invoker set search_path = '' as $$
declare
    s public.question_set;
    pos int;
    qid bigint;
    i int;
begin
    if coalesce(array_length(p_questions, 1), 0) = 0 then
        raise exception 'no questions picked';
    end if;
    select * into s from public.question_set where id = p_set;
    if not found or s.owner_id is distinct from auth.uid() or s.pack_id is not null then
        raise exception 'not your list';
    end if;
    select coalesce(max(position), 0) into pos from public.question_set_item where set_id = p_set;
    for i in 1 .. array_length(p_questions, 1) loop
        if not public.question_visible(p_questions[i]) then
            raise exception 'question % not found', p_questions[i];
        end if;
        -- copy first, in its own statement: the policy on set items must see it
        qid := public.copy_question(p_questions[i], s.tenant_id);
        insert into public.question_set_item (set_id, question_id, position) values (p_set, qid, pos + i);
    end loop;
    -- the version and updated_at move with each item (trg_item_version)
    return array_length(p_questions, 1);
end;
$$;

revoke execute on function public.add_to_set(bigint, bigint[]) from public, anon;
grant execute on function public.add_to_set(bigint, bigint[]) to authenticated;

notify pgrst, 'reload schema';
