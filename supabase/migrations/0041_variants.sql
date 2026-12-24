-- Questions with changing numbers (2026-12-22, docs/QUADRATIC.md piece 3,
-- docs/VARIANTS.md option C):
--
--   a question can have variants, made and checked in advance by a script
--     (supabase/seed/qf/templates.mjs): its own text, and per part its own prompt,
--     choices, key (with traps) and worked solution. Variant 1 is the question itself
--   practice (Explore) shows one variant per question and run; "New numbers" gives
--     the next. Answers are graded against that variant's key
--   live practice, hand-outs, the editor and the marketplace preview use the
--     question itself (variant 1): one set of numbers for the whole class
--   editing a question drops its variants: they would no longer fit it
--   copying a question (clone, copy to a set) copies its variants
--
-- Run as supabase_admin:
--   ssh dev1-u26 "docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres" < supabase/migrations/0041_variants.sql

begin;

create table public.question_variant (
    question_id bigint   not null references public.question (id) on delete cascade,
    no          smallint not null check (no between 1 and 200),
    text        text     not null default '' check (char_length(text) <= 10000),
    -- one entry per part, in the parts' order: {prompt, choices, key, solution}
    parts       jsonb    not null check (jsonb_typeof(parts) = 'array'),
    primary key (question_id, no)
);

-- Keys are in it: read like the parts themselves, written by the owner.
alter table public.question_variant enable row level security;
create policy variant_read on public.question_variant
    for select to authenticated using (public.question_visible(question_id));
create policy variant_write on public.question_variant
    for all to authenticated
    using (public.owns_question(question_id)) with check (public.owns_question(question_id));
grant select, insert, delete on public.question_variant to authenticated;

alter table public.practice_answer add column if not exists variant smallint;

-- ---------------------------------------------------------------------------
-- An edited question loses its variants (an unchanged save keeps them).
-- ---------------------------------------------------------------------------
create function public.trg_variant_drop()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if tg_table_name = 'question' then
        if new.text is distinct from old.text then
            delete from public.question_variant where question_id = new.id;
        end if;
        return null;
    end if;
    if tg_op = 'UPDATE' then
        if (new.question_id, new.position, new.prompt, new.answer_type, new.choices, new.key, new.solution, new.points)
           is not distinct from
           (old.question_id, old.position, old.prompt, old.answer_type, old.choices, old.key, old.solution, old.points) then
            return null;
        end if;
        delete from public.question_variant where question_id in (old.question_id, new.question_id);
    elsif tg_op = 'INSERT' then
        delete from public.question_variant where question_id = new.question_id;
    else
        delete from public.question_variant where question_id = old.question_id;
    end if;
    return null;
end;
$$;
revoke execute on function public.trg_variant_drop() from public, anon, authenticated;

create trigger trg_question_variant_drop after update of text on public.question
    for each row execute function public.trg_variant_drop();
create trigger trg_part_variant_drop after insert or update or delete on public.question_part
    for each row execute function public.trg_variant_drop();

-- ---------------------------------------------------------------------------
-- Copies keep the variants (0038 copy_question, plus the last insert).
-- ---------------------------------------------------------------------------
create or replace function public.copy_question(qid bigint, tid bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
    new_id bigint;
begin
    insert into public.question (tenant_id, owner_id, text, topic, licence_id)
    select tid, auth.uid(), q.text, q.topic, q.licence_id from public.question q where q.id = qid
    returning id into new_id;
    if new_id is null then
        raise exception 'question % not found', qid;
    end if;
    insert into public.question_part
        (question_id, position, prompt, answer_type, choices, key, solution, points)
    select new_id, p.position, p.prompt, p.answer_type, p.choices, p.key, p.solution, p.points
    from public.question_part p where p.question_id = qid order by p.position;
    insert into public.question_variant (question_id, no, text, parts)
    select new_id, v.no, v.text, v.parts from public.question_variant v where v.question_id = qid;
    return new_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Which variant a run shows: the same for a given round, a different one for
-- the next round, and not the same number for every question. 0 without variants.
-- ---------------------------------------------------------------------------
create function public.variant_for(qid bigint, p_round int)
returns smallint language sql stable security definer set search_path = '' as $$
    select case when p_round is null or n = 0 then 0
                else (1 + ((p_round::bigint % n + n) % n + qid % n) % n)::smallint end
    from (select count(*)::bigint as n from public.question_variant where question_id = qid) c;
$$;
revoke execute on function public.variant_for(bigint, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- practice_set() as in 0032, with a round: questions with variants show the
-- round's variant, and say which one and how many there are.
-- ---------------------------------------------------------------------------
drop function public.practice_set(bigint);
create function public.practice_set(p_set bigint, p_round int default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    s public.question_set;
    v_questions jsonb := '[]'::jsonb;
    qjson jsonb;
    q record;
    pt record;
    qno int := 0;
    pno int;
    pidx int;
    total int := 0;
    rev boolean;
    vno smallint;
    vn int;
    vr public.question_variant;
    vp jsonb;
begin
    if not public.set_practicable(p_set) then
        return null;
    end if;
    select * into s from public.question_set where id = p_set;
    for q in
        select qq.* from public.question_set_item i
        join public.question qq on qq.id = i.question_id
        where i.set_id = p_set order by i.position
    loop
        vno := public.variant_for(q.id, p_round);
        vr := null;
        if vno > 0 then
            select * into vr from public.question_variant where question_id = q.id and no = vno;
            select count(*) into vn from public.question_variant where question_id = q.id;
        end if;
        pno := 0;
        pidx := 0;
        qjson := jsonb_build_object('id', q.id, 'no', qno + 1,
                                    'text', coalesce(vr.text, q.text), 'parts', '[]'::jsonb);
        if vr.no is not null then
            qjson := qjson || jsonb_build_object('variant', vr.no, 'variants', vn);
        end if;
        for pt in select * from public.question_part where question_id = q.id order by position, id loop
            vp := case when vr.no is not null then vr.parts -> pidx end;
            pidx := pidx + 1;
            rev := public.reveal_ready(pt.answer_type, pt.solution);
            if not rev and not public.key_is_complete(pt.answer_type, pt.key) then
                continue;
            end if;
            pno := pno + 1;
            qjson := jsonb_set(qjson, '{parts}', (qjson -> 'parts') || jsonb_build_object(
                'id', pt.id,
                'label', chr(96 + pno),
                'prompt', coalesce(vp ->> 'prompt', pt.prompt),
                'type', pt.answer_type,
                'points', case when rev then 0 else pt.points end,
                'choices', case when pt.answer_type = 'choice' then coalesce(vp -> 'choices', pt.choices)
                                else '[]'::jsonb end
            ));
            total := total + case when rev then 0 else pt.points end;
        end loop;
        if pno > 0 then
            qno := qno + 1;
            v_questions := v_questions || qjson;
        end if;
    end loop;
    return jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'description', s.description,
        'subject', s.subject,
        'tags', to_jsonb(s.tags),
        'author', public.set_author(s.id),
        'total_points', total,
        'questions', v_questions
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- check_practice() as in 0040; an answer may name its variant
-- ({part_id, variant, response}) and is graded against that variant's key.
-- ---------------------------------------------------------------------------
create or replace function public.check_practice(p_set bigint, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    a jsonb;
    pid bigint;
    pt public.question_part;
    resp jsonb;
    ok boolean;
    note text;
    vno smallint;
    vp jsonb;
    v_out jsonb := '[]'::jsonb;
begin
    -- a kept session whose account was deleted (e.g. a reset dev box)
    if auth.uid() is null or not exists (select 1 from auth.users u where u.id = auth.uid()) then
        raise exception 'Your session has ended. Reload the page to continue.';
    end if;
    if not public.set_practicable(p_set) then
        raise exception 'set not found';
    end if;
    if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 50 then
        raise exception 'answers must be a list';
    end if;
    for a in select * from jsonb_array_elements(p_answers) loop
        pid := (a ->> 'part_id')::bigint;
        select p.* into pt
        from public.question_part p
        join public.question_set_item i on i.question_id = p.question_id
        where p.id = pid and i.set_id = p_set;
        if not found then
            raise exception 'unknown part %', pid;
        end if;

        -- the variant's key, solution and choices in place of the part's own
        vno := null;
        if jsonb_typeof(a -> 'variant') = 'number' then
            select v.no, v.parts -> (
                       select count(*)::int from public.question_part o
                       where o.question_id = pt.question_id and (o.position, o.id) < (pt.position, pt.id))
            into vno, vp
            from public.question_variant v
            where v.question_id = pt.question_id and v.no = (a ->> 'variant')::numeric;
            if vno is null then
                raise exception 'unknown variant';
            end if;
            if vp is not null then
                pt.key := coalesce(vp -> 'key', pt.key);
                pt.solution := coalesce(vp ->> 'solution', pt.solution);
            end if;
        end if;

        if pt.answer_type = 'reveal' then
            if not public.reveal_ready(pt.answer_type, pt.solution) then
                continue;
            end if;
            insert into public.practice_answer (set_id, part_id, user_id, response, correct, trap, variant)
            values (p_set, pid, auth.uid(), '{}'::jsonb, true, false, vno);
            v_out := v_out || jsonb_build_object(
                'part_id', pid, 'response', '{}'::jsonb, 'correct', true, 'earned', 0, 'points', 0,
                'key', null, 'solution', pt.solution, 'trap', null,
                'reactions', public.part_reactions(pid));
            continue;
        end if;

        if not public.key_is_complete(pt.answer_type, pt.key) then
            continue;
        end if;
        if pt.answer_type in ('number', 'text') then
            resp := jsonb_build_object('value', left(coalesce(a -> 'response' ->> 'value', ''),
                                                     case when pt.answer_type = 'text' then 200 else 60 end));
            if btrim(resp ->> 'value') = '' then
                continue;
            end if;
        else
            if jsonb_typeof(a -> 'response' -> 'choices') <> 'array'
               or jsonb_array_length(a -> 'response' -> 'choices') = 0 then
                continue;
            end if;
            resp := jsonb_build_object('choices', a -> 'response' -> 'choices');
        end if;

        ok := public.part_correct(pt.answer_type, pt.key, resp);
        note := case when not ok then public.trap_note(pt.answer_type, pt.key, resp) end;

        insert into public.practice_answer (set_id, part_id, user_id, response, correct, trap, variant)
        values (p_set, pid, auth.uid(), resp, ok, note is not null, vno);

        v_out := v_out || jsonb_build_object(
            'part_id', pid,
            'response', resp,
            'correct', ok,
            'earned', case when ok then pt.points else 0 end,
            'points', pt.points,
            'key', case pt.answer_type when 'number' then pt.key -> 'value'
                                       when 'text' then pt.key -> 'accepted'
                                       else pt.key -> 'correct' end,
            'solution', pt.solution,
            'trap', note
        );
    end loop;
    return v_out;
end;
$$;

revoke execute on function public.practice_set(bigint, int) from public, anon;
grant execute on function public.practice_set(bigint, int) to authenticated;

notify pgrst, 'reload schema';
commit;
