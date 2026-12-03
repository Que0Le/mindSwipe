-- Phase 3: tags on exercise lists, and room for a long note (2026-12-03).
-- Tags are free words ("Klasse 7", "Wiederholung"): trimmed, at most 40
-- characters each and 20 per list, the same tag only once (case aside).

alter table public.question_set
    add column if not exists tags text[] not null default '{}'
        check (cardinality(tags) <= 20);
create index if not exists idx_set_tags on public.question_set using gin (tags);
grant update (tags) on public.question_set to authenticated;

-- A JSON list of tags as stored: cleaned, first spelling of each kept, in order.
create or replace function public.clean_tags(j jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare
    tags text[] := '{}';
    x text;
    t text;
begin
    if j is null or jsonb_typeof(j) <> 'array' then
        return tags;
    end if;
    for x in select jsonb_array_elements_text(j) loop
        t := left(regexp_replace(btrim(x), '\s+', ' ', 'g'), 40);
        if t <> '' and not exists (select 1 from unnest(tags) o where lower(o) = lower(t)) then
            tags := tags || t;
            exit when cardinality(tags) = 20;
        end if;
    end loop;
    return tags;
end;
$$;

-- As in 0019, with tags.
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
        insert into public.question_set (tenant_id, owner_id, title, folder, description, tags)
        values ((p ->> 'tenant_id')::bigint, auth.uid(), btrim(p ->> 'title'),
                nullif(btrim(p ->> 'folder'), ''), nullif(btrim(p ->> 'description'), ''), v_tags)
        returning id, tenant_id into sid, tid;
    else
        update public.question_set
        set title = btrim(p ->> 'title'),
            folder = nullif(btrim(p ->> 'folder'), ''),
            description = nullif(btrim(p ->> 'description'), ''),
            tags = v_tags,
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

-- As in 0019; a copy keeps the tags.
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
        (tenant_id, owner_id, folder, title, description, tags, cloned_from, cloned_version)
    values (p_tenant, auth.uid(), src.folder, src.title, src.description, src.tags,
            case when src.pack_id is not null then src.id end,
            case when src.pack_id is not null then src.version end)
    returning id into new_id;
    perform public.copy_set_items(src.id, new_id, p_tenant);
    return new_id;
end;
$$;

notify pgrst, 'reload schema';
