-- 0037: teachers publish their own lists (2026-12-13).
--
-- question_set.visibility (0031) had no way to change it but SQL. Now:
--
--   set_visibility(set, 'private' | 'unlisted' | 'public')
--
-- Only the list's owner. Unlisted: anyone with the link can practise it.
-- Public: also listed and searchable in Explore. A list goes out only when
-- every part can be practised (a complete key, or a reveal card with
-- something to reveal), so nobody meets a half-finished list. published_at is
-- the first time it went public; it stays when the list goes private and
-- comes back.
--
-- Edits saved later are what visitors see: the list is shared, not a copy.

begin;

create or replace function public.set_visibility(p_set bigint, p_visibility text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    s public.question_set;
    n int;
    unfinished text;
begin
    select * into s from public.question_set where id = p_set and owner_id = auth.uid() for update;
    if not found then
        raise exception 'Only your own lists can be shared.';
    end if;
    if p_visibility is null or p_visibility not in ('private', 'unlisted', 'public') then
        raise exception 'Choose private, link only or public.';
    end if;

    if p_visibility <> 'private' then
        select count(*) into n from public.question_set_item where set_id = p_set;
        if n = 0 then
            raise exception 'An empty list can''t be shared. Add questions first.';
        end if;
        -- the first unfinished question, by its number in the list
        select 'Question ' || x.no into unfinished
        from (
            select row_number() over (order by i.position, i.question_id) as no, i.question_id
            from public.question_set_item i where i.set_id = p_set
        ) x
        where not exists (select 1 from public.question_part p where p.question_id = x.question_id)
           or exists (
                select 1 from public.question_part p
                where p.question_id = x.question_id
                  and not public.key_is_complete(p.answer_type, p.key)
                  and not public.reveal_ready(p.answer_type, p.solution))
        order by x.no
        limit 1;
        if unfinished is not null then
            raise exception '% still needs an answer (or, for a reveal card, a solution). Finish it before sharing.', unfinished;
        end if;
    end if;

    update public.question_set
    set visibility = p_visibility,
        published_at = case when p_visibility = 'public' then coalesce(published_at, now()) else published_at end
    where id = p_set
    returning * into s;
    return jsonb_build_object('visibility', s.visibility, 'published_at', s.published_at);
end;
$$;

revoke execute on function public.set_visibility(bigint, text) from public, anon;
grant execute on function public.set_visibility(bigint, text) to authenticated;

commit;
