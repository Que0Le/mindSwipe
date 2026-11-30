-- mindSwipe Phase 3 — the classroom: questions with parts, sets, course-pack
-- templates, tasks, class logins. See docs/PHASE3.md.
--
-- This sits beside the swipe cards (post / playlist / assignment), which keep
-- working as before. The classroom model differs in one load-bearing way:
-- ANSWER KEYS NEVER REACH A STUDENT.
--
--   * question / question_part (which hold the keys) are readable only by their
--     owner, and templates only by staff. Students have no path to them.
--   * A task is a frozen snapshot: task.content is what students see (no keys),
--     task_key holds the keys (staff only). Editing the set later changes
--     neither, so a handed-out task never moves.
--   * Students answer through submit_answers(); the database grades and returns
--     the verdict + solution for the parts they have answered, and nothing else.
--   * Correctness is derived on read, never stored, so fixing a key in task_key
--     regrades every answer at once.
--
-- Templates are our course packs (pack + question_set.pack_id). Cloning copies
-- the questions, so a teacher's edits stay theirs; question_set.version counts
-- template edits, and a clone remembers the version it copied, so the app can
-- offer an update without forcing one.

-- ---------------------------------------------------------------------------
-- Checking answers
-- ---------------------------------------------------------------------------

-- A number as students write it: 5, -5, −5, 0,5, 0.5, .5, 1/2, 1 1/2, \frac12,
-- 1.000,5 (German thousands), 1 000 (spaced thousands). NULL if unreadable.
-- Keep in step with parseNumber() in frontend/src/answers.ts.
create or replace function public.parse_number(t text)
returns numeric language plpgsql immutable set search_path = '' as $$
declare
    s text;
    m text[];
    sign numeric := 1;
begin
    if t is null then
        return null;
    end if;
    s := btrim(t);
    s := replace(replace(replace(s, '−', '-'), '–', '-'), chr(160), ' ');
    s := regexp_replace(s, '^\$+\s*(.*?)\s*\$+$', '\1');
    s := replace(replace(s, '{,}', ','), '{.}', '.');
    s := btrim(s);
    if s like '-%' then
        sign := -1;
        s := btrim(substr(s, 2));
    elsif s like '+%' then
        s := btrim(substr(s, 2));
    end if;
    if s = '' or length(s) > 40 then
        return null;
    end if;

    -- mixed number: 1 1/2
    m := regexp_match(s, '^(\d+)\s+(\d+)\s*/\s*(\d+)$');
    if m is not null then
        if m[3]::numeric = 0 then return null; end if;
        return sign * (m[1]::numeric + m[2]::numeric / m[3]::numeric);
    end if;

    s := replace(s, ' ', '');

    -- \frac{a}{b}, \dfrac{a}{b}, \frac12
    m := regexp_match(s, '^\\[dt]?frac(?:\{(\d+)\}|(\d))(?:\{(\d+)\}|(\d))$');
    if m is not null then
        if coalesce(m[3], m[4])::numeric = 0 then return null; end if;
        return sign * coalesce(m[1], m[2])::numeric / coalesce(m[3], m[4])::numeric;
    end if;

    -- a/b
    m := regexp_match(s, '^(\d+(?:[.,]\d+)?)/(\d+(?:[.,]\d+)?)$');
    if m is not null then
        if replace(m[2], ',', '.')::numeric = 0 then return null; end if;
        return sign * replace(m[1], ',', '.')::numeric / replace(m[2], ',', '.')::numeric;
    end if;

    -- Thousands separators only where they can't be a decimal point:
    -- 1.000,5 and 1.000.000 (German), 1,000.5 and 1,000,000 (English).
    -- A lone 1.500 or 1,500 stays a decimal (1.5).
    if s ~ '^[1-9]\d{0,2}(\.\d{3})+,\d+$' or s ~ '^[1-9]\d{0,2}(\.\d{3}){2,}$' then
        return sign * replace(replace(s, '.', ''), ',', '.')::numeric;
    end if;
    if s ~ '^[1-9]\d{0,2}(,\d{3})+\.\d+$' or s ~ '^[1-9]\d{0,2}(,\d{3}){2,}$' then
        return sign * replace(s, ',', '')::numeric;
    end if;
    -- plain decimal with either separator
    if s ~ '^(\d+([.,]\d*)?|[.,]\d+)$' then
        return sign * replace(s, ',', '.')::numeric;
    end if;
    return null;
end;
$$;

-- Is one response right? kind: number | single | multiple.
--   number:   key {"value":"7/8","tolerance":"0.01"?}   response {"value":"0,875"}
--   choices:  key {"correct":["c2"]}                    response {"choices":["c2"]}
create or replace function public.part_correct(kind text, key jsonb, response jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
    k numeric;
    r numeric;
    tol numeric;
begin
    if key is null or response is null then
        return false;
    end if;
    if kind = 'number' then
        k := public.parse_number(key ->> 'value');
        r := public.parse_number(response ->> 'value');
        if k is null or r is null then
            return false;
        end if;
        tol := coalesce(public.parse_number(key ->> 'tolerance'), 0);
        return abs(r - k) <= abs(tol) + 0.000000001 * greatest(1, abs(k));
    elsif kind in ('single', 'multiple') then
        if jsonb_typeof(response -> 'choices') <> 'array'
           or jsonb_array_length(response -> 'choices') = 0 then
            return false;
        end if;
        return public.selected_is_correct(response -> 'choices', key -> 'correct');
    end if;
    return false;
end;
$$;

-- Has this part got a usable key?
create or replace function public.key_is_complete(kind text, key jsonb)
returns boolean language sql immutable set search_path = '' as $$
    select case
        when kind = 'number' then public.parse_number(key ->> 'value') is not null
        when kind in ('single', 'multiple') then
            jsonb_typeof(key -> 'correct') = 'array' and jsonb_array_length(key -> 'correct') > 0
        else false
    end;
$$;

-- ---------------------------------------------------------------------------
-- Access helpers (SECURITY DEFINER so policies don't recurse through RLS)
-- ---------------------------------------------------------------------------

-- Teaches somewhere: may browse our templates.
create or replace function public.is_any_staff()
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.membership m
        where m.user_id = auth.uid() and m.role in ('teacher', 'tenant_admin', 'author')
    );
$$;

-- The caller teaches this group (any non-student role on it).
create or replace function public.teaches_group(gid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1
        from public.group_member gm
        join public.learning_group g on g.id = gm.group_id
        where gm.group_id = gid and gm.user_id = auth.uid() and gm.role <> 'student'
          and public.is_staff(g.tenant_id)
    );
$$;

-- The caller is a student in this group.
create or replace function public.in_group(gid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.group_member gm
        where gm.group_id = gid and gm.user_id = auth.uid() and gm.role = 'student'
    );
$$;

-- ---------------------------------------------------------------------------
-- Course packs (our templates)
-- ---------------------------------------------------------------------------
insert into public.tenant (kind, name, slug)
values ('provider', 'mindSwipe', 'mindswipe')
on conflict (slug) do nothing;

create table public.pack (
    id          bigint generated always as identity primary key,
    tenant_id   bigint      not null references public.tenant (id),
    title       text        not null,
    description text,
    published   boolean     not null default false,
    created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Questions, sets
-- ---------------------------------------------------------------------------
create table public.question (
    id         bigint generated always as identity primary key,
    tenant_id  bigint      not null references public.tenant (id),
    owner_id   uuid        default auth.uid() references auth.users (id) on delete cascade,
    text       text        not null default '' check (char_length(text) <= 10000),
    topic      text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index idx_question_owner on public.question (owner_id);

create table public.question_part (
    id          bigint generated always as identity primary key,
    question_id bigint      not null references public.question (id) on delete cascade,
    position    int         not null default 0,
    prompt      text        not null default '' check (char_length(prompt) <= 4000),
    answer_type text        not null default 'number'
                check (answer_type in ('number', 'single', 'multiple')),
    choices     jsonb       not null default '[]'::jsonb,   -- [{id, text}]
    key         jsonb       not null default '{}'::jsonb,   -- see part_correct()
    solution    text        check (char_length(solution) <= 4000),
    points      int         not null default 1 check (points between 0 and 100)
);
create index idx_part_question on public.question_part (question_id, position);

create table public.question_set (
    id             bigint generated always as identity primary key,
    tenant_id      bigint      not null references public.tenant (id),
    owner_id       uuid        default auth.uid() references auth.users (id) on delete cascade,
    pack_id        bigint      references public.pack (id) on delete cascade,  -- set = template
    folder         text,
    title          text        not null check (char_length(title) between 1 and 200),
    description    text,
    version        int         not null default 1,
    cloned_from    bigint      references public.question_set (id) on delete set null,
    cloned_version int,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now()
);
create index idx_set_owner on public.question_set (owner_id);
create index idx_set_pack  on public.question_set (pack_id);

create table public.question_set_item (
    set_id      bigint not null references public.question_set (id) on delete cascade,
    question_id bigint not null references public.question (id) on delete cascade,
    position    int    not null default 0,
    primary key (set_id, question_id)
);
create index idx_set_item_question on public.question_set_item (question_id);

-- Visible: the caller's own, or a published template (to anyone who teaches).
create or replace function public.set_visible(sid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.question_set s
        left join public.pack p on p.id = s.pack_id
        where s.id = sid
          and (s.owner_id = auth.uid()
               or (p.published and public.is_any_staff()))
    );
$$;

create or replace function public.question_visible(qid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.question q where q.id = qid and q.owner_id = auth.uid())
        or exists (
            select 1 from public.question_set_item i
            join public.question_set s on s.id = i.set_id
            join public.pack p on p.id = s.pack_id
            where i.question_id = qid and p.published and public.is_any_staff()
        );
$$;

create or replace function public.owns_question(qid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.question q where q.id = qid and q.owner_id = auth.uid());
$$;

create or replace function public.owns_set(sid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.question_set s where s.id = sid and s.owner_id = auth.uid());
$$;

-- A template edit bumps the version of every set that holds the question, so
-- clones can offer the update. Also keeps updated_at honest.
create or replace function public.bump_set_version()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    qid bigint;
    sid bigint;
begin
    if tg_table_name = 'question_set_item' then
        sid := coalesce(new.set_id, old.set_id);
        update public.question_set set version = version + 1, updated_at = now() where id = sid;
        return null;
    end if;
    if tg_table_name = 'question_part' then
        qid := coalesce(new.question_id, old.question_id);
    else
        qid := coalesce(new.id, old.id);
        if tg_op = 'UPDATE' then
            new.updated_at := now();
        end if;
    end if;
    update public.question_set set version = version + 1, updated_at = now()
    where id in (select i.set_id from public.question_set_item i where i.question_id = qid);
    return case when tg_table_name = 'question' and tg_op = 'UPDATE' then new else null end;
end;
$$;

create trigger trg_question_version before update on public.question
    for each row execute function public.bump_set_version();
create trigger trg_part_version after insert or update or delete on public.question_part
    for each row execute function public.bump_set_version();
create trigger trg_item_version after insert or delete on public.question_set_item
    for each row execute function public.bump_set_version();

-- ---------------------------------------------------------------------------
-- Groups: the teacher's private notes
-- ---------------------------------------------------------------------------
create table public.group_note (
    group_id   bigint      not null references public.learning_group (id) on delete cascade,
    user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
    body       text        not null default '' check (char_length(body) <= 20000),
    updated_at timestamptz not null default now(),
    primary key (group_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Tasks: a frozen copy of a set, handed to a group
-- ---------------------------------------------------------------------------
create table public.task (
    id           bigint generated always as identity primary key,
    tenant_id    bigint      not null references public.tenant (id),
    group_id     bigint      not null references public.learning_group (id) on delete cascade,
    set_id       bigint      references public.question_set (id) on delete set null,
    created_by   uuid        default auth.uid() references auth.users (id) on delete set null,
    title        text        not null check (char_length(title) between 1 and 200),
    kind         text        not null check (kind in ('in_class', 'homework', 'extra')),
    starts_at    timestamptz not null default now(),
    due_at       timestamptz,
    content      jsonb       not null,          -- what students see; never a key
    topics       text[]      not null default '{}',
    total_points int         not null default 0,
    created_at   timestamptz not null default now(),
    check (due_at is null or due_at > starts_at)
);
create index idx_task_group on public.task (group_id, starts_at desc);
create index idx_task_set   on public.task (set_id);

create table public.task_key (
    task_id     bigint not null references public.task (id) on delete cascade,
    part_id     bigint not null,               -- id inside task.content
    question_no int    not null,
    label       text   not null,               -- "1a"
    answer_type text   not null,
    key         jsonb  not null,
    solution    text,
    points      int    not null,
    primary key (task_id, part_id)
);

create table public.task_answer (
    id         bigint generated always as identity primary key,
    task_id    bigint      not null references public.task (id) on delete cascade,
    part_id    bigint      not null,
    user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
    response   jsonb       not null,
    created_at timestamptz not null default now(),
    unique (task_id, user_id, part_id),        -- the first answer counts
    foreign key (task_id, part_id) references public.task_key (task_id, part_id) on delete cascade
);
create index idx_task_answer_user on public.task_answer (user_id, task_id);

-- The teacher's word beats the computed score (step 5 builds the screen).
create table public.task_override (
    task_id    bigint      not null,
    part_id    bigint      not null,
    user_id    uuid        not null references auth.users (id) on delete cascade,
    points     numeric     not null check (points >= 0),
    set_by     uuid        default auth.uid() references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    primary key (task_id, user_id, part_id),
    foreign key (task_id, part_id) references public.task_key (task_id, part_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.pack              enable row level security;
alter table public.question          enable row level security;
alter table public.question_part     enable row level security;
alter table public.question_set      enable row level security;
alter table public.question_set_item enable row level security;
alter table public.group_note        enable row level security;
alter table public.task              enable row level security;
alter table public.task_key          enable row level security;
alter table public.task_answer       enable row level security;
alter table public.task_override     enable row level security;

create policy pack_read on public.pack
    for select to authenticated using (published and public.is_any_staff());

-- The owner check is inline (not only in set_visible) so that INSERT ...
-- RETURNING can see the row it just wrote.
create policy set_read on public.question_set
    for select to authenticated
    using (owner_id = auth.uid() or (pack_id is not null and public.set_visible(id)));
create policy set_insert on public.question_set
    for insert to authenticated
    with check (owner_id = auth.uid() and pack_id is null and public.can_author(tenant_id));
create policy set_update on public.question_set
    for update to authenticated
    using (owner_id = auth.uid())
    with check (owner_id = auth.uid() and pack_id is null);
create policy set_delete on public.question_set
    for delete to authenticated using (owner_id = auth.uid());

create policy question_read on public.question
    for select to authenticated
    using (owner_id = auth.uid() or (owner_id is null and public.question_visible(id)));
create policy question_insert on public.question
    for insert to authenticated
    with check (owner_id = auth.uid() and public.can_author(tenant_id));
create policy question_update on public.question
    for update to authenticated
    using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy question_delete on public.question
    for delete to authenticated using (owner_id = auth.uid());

create policy part_read on public.question_part
    for select to authenticated using (public.question_visible(question_id));
create policy part_write on public.question_part
    for all to authenticated
    using (public.owns_question(question_id)) with check (public.owns_question(question_id));

create policy item_read on public.question_set_item
    for select to authenticated using (public.set_visible(set_id));
create policy item_write on public.question_set_item
    for all to authenticated
    using (public.owns_set(set_id))
    with check (public.owns_set(set_id) and public.owns_question(question_id));

create policy group_note_own on public.group_note
    for all to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid() and public.teaches_group(group_id));

-- Students see a task of their group once it has started; teachers of the
-- group see all of its tasks. Tasks are created only by create_task().
create policy task_read on public.task
    for select to authenticated
    using (public.teaches_group(group_id) or (public.in_group(group_id) and starts_at <= now()));
create policy task_update on public.task
    for update to authenticated
    using (public.teaches_group(group_id)) with check (public.teaches_group(group_id));
create policy task_delete on public.task
    for delete to authenticated using (public.teaches_group(group_id));

create or replace function public.teaches_task(tid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.task t where t.id = tid and public.teaches_group(t.group_id));
$$;

-- Keys: teachers of the group only. Updating one regrades every answer.
create policy task_key_read on public.task_key
    for select to authenticated using (public.teaches_task(task_id));
create policy task_key_update on public.task_key
    for update to authenticated
    using (public.teaches_task(task_id)) with check (public.teaches_task(task_id));

-- Answers: your own, or your group's if you teach it. Written by submit_answers().
create policy task_answer_read on public.task_answer
    for select to authenticated
    using (user_id = auth.uid() or public.teaches_task(task_id));

create policy task_override_staff on public.task_override
    for all to authenticated
    using (public.teaches_task(task_id)) with check (public.teaches_task(task_id));

-- Supabase's default privileges grant everything on new tables to anon and
-- authenticated; start from nothing, then grant what the app uses. Updates
-- are limited to the columns the app edits.
revoke all on public.pack, public.question, public.question_part, public.question_set,
    public.question_set_item, public.group_note, public.task, public.task_key,
    public.task_answer, public.task_override
    from anon, authenticated;
grant select on public.pack to authenticated;
grant select, insert, delete on public.question          to authenticated;
grant update (text, topic, updated_at) on public.question to authenticated;
grant select, insert, delete on public.question_part     to authenticated;
grant update (position, prompt, answer_type, choices, key, solution, points)
    on public.question_part to authenticated;
grant select, insert, delete on public.question_set      to authenticated;
grant update (title, folder, description, updated_at, cloned_version)
    on public.question_set to authenticated;
grant select, insert, update, delete on public.question_set_item to authenticated;
grant select, insert, update, delete on public.group_note        to authenticated;
grant select, delete         on public.task              to authenticated;
grant update (title, starts_at, due_at) on public.task   to authenticated;
grant select                 on public.task_key          to authenticated;
grant update (key, solution) on public.task_key          to authenticated;
grant select                         on public.task_answer       to authenticated;
grant select, insert, update, delete on public.task_override     to authenticated;

-- ---------------------------------------------------------------------------
-- Results (security_invoker: only teachers can read task_key, so a student
-- gets no rows here; their feedback comes from my_task_feedback())
-- ---------------------------------------------------------------------------
create view public.task_answer_score with (security_invoker = true) as
select a.task_id, a.user_id, a.part_id, a.response, a.created_at,
       public.part_correct(k.answer_type, k.key, a.response) as correct,
       coalesce(o.points,
                case when public.part_correct(k.answer_type, k.key, a.response)
                     then k.points else 0 end)              as earned,
       k.points
from public.task_answer a
join public.task_key k on k.task_id = a.task_id and k.part_id = a.part_id
left join public.task_override o
       on o.task_id = a.task_id and o.part_id = a.part_id and o.user_id = a.user_id;

create view public.task_student_result with (security_invoker = true) as
select task_id, user_id,
       count(*)        as answered,
       sum(earned)     as earned,
       sum(points)     as possible,
       max(created_at) as last_at
from public.task_answer_score
group by task_id, user_id;

-- One row per task: how far the group got. No names.
create view public.task_overview with (security_invoker = true) as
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
       coalesce(sum(r.possible), 0)                                      as possible
from public.task t
left join parts p on p.task_id = t.id
left join public.task_student_result r on r.task_id = t.id
group by t.id, t.group_id, p.parts;

-- Per part: how many answered, how many right. No names.
create view public.task_part_stats with (security_invoker = true) as
select k.task_id, k.part_id, k.question_no, k.label, k.answer_type, k.key, k.points,
       count(s.user_id)                      as answers,
       count(s.user_id) filter (where s.correct) as correct
from public.task_key k
left join public.task_answer_score s on s.task_id = k.task_id and s.part_id = k.part_id
group by k.task_id, k.part_id, k.question_no, k.label, k.answer_type, k.key, k.points;

revoke all on public.task_answer_score, public.task_student_result,
    public.task_overview, public.task_part_stats from anon, authenticated;
grant select on public.task_answer_score   to authenticated;
grant select on public.task_student_result to authenticated;
grant select on public.task_overview       to authenticated;
grant select on public.task_part_stats     to authenticated;

-- ---------------------------------------------------------------------------
-- Library functions (SECURITY INVOKER: RLS above does the access control)
-- ---------------------------------------------------------------------------

-- Copy one question (and its parts) into the caller's library.
create or replace function public.copy_question(qid bigint, tid bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
    new_id bigint;
begin
    insert into public.question (tenant_id, owner_id, text, topic)
    select tid, auth.uid(), q.text, q.topic from public.question q where q.id = qid
    returning id into new_id;
    if new_id is null then
        raise exception 'question % not found', qid;
    end if;
    insert into public.question_part
        (question_id, position, prompt, answer_type, choices, key, solution, points)
    select new_id, p.position, p.prompt, p.answer_type, p.choices, p.key, p.solution, p.points
    from public.question_part p where p.question_id = qid order by p.position;
    return new_id;
end;
$$;

-- Copy a set's questions, in order, onto the end of another set.
create or replace function public.copy_set_items(src bigint, dst bigint, tid bigint)
returns void language plpgsql security invoker set search_path = '' as $$
declare
    r record;
    pos int;
    qid bigint;
begin
    select coalesce(max(position), 0) into pos from public.question_set_item where set_id = dst;
    for r in
        select question_id from public.question_set_item where set_id = src order by position
    loop
        pos := pos + 1;
        -- copy first: the item's policy can't see a row written in its own statement
        qid := public.copy_question(r.question_id, tid);
        insert into public.question_set_item (set_id, question_id, position) values (dst, qid, pos);
    end loop;
end;
$$;

-- Clone a template (or any visible set) into the caller's library.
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
        (tenant_id, owner_id, folder, title, description, cloned_from, cloned_version)
    values (p_tenant, auth.uid(), src.folder, src.title, src.description,
            case when src.pack_id is not null then src.id end,
            case when src.pack_id is not null then src.version end)
    returning id into new_id;
    perform public.copy_set_items(src.id, new_id, p_tenant);
    return new_id;
end;
$$;

-- Take the template's newer version: the clone's questions are replaced.
create or replace function public.refresh_clone(p_set bigint)
returns void language plpgsql security invoker set search_path = '' as $$
declare
    mine public.question_set;
    src public.question_set;
begin
    select * into mine from public.question_set where id = p_set and owner_id = auth.uid();
    if not found or mine.cloned_from is null then
        raise exception 'not a copy of a template';
    end if;
    select * into src from public.question_set where id = mine.cloned_from;
    if not found then
        raise exception 'the template is no longer available';
    end if;
    delete from public.question
    where id in (select question_id from public.question_set_item where set_id = p_set)
      and owner_id = auth.uid();
    perform public.copy_set_items(src.id, p_set, mine.tenant_id);
    update public.question_set set cloned_version = src.version where id = p_set;
end;
$$;

-- A new set from picked questions (the basket). Questions are copied.
create or replace function public.set_from_questions(p_tenant bigint, p_title text, p_questions bigint[])
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
    new_id bigint;
    qid bigint;
    i int;
begin
    if coalesce(array_length(p_questions, 1), 0) = 0 then
        raise exception 'no questions picked';
    end if;
    insert into public.question_set (tenant_id, owner_id, title)
    values (p_tenant, auth.uid(), btrim(p_title))
    returning id into new_id;
    for i in 1 .. array_length(p_questions, 1) loop
        if not public.question_visible(p_questions[i]) then
            raise exception 'question % not found', p_questions[i];
        end if;
        qid := public.copy_question(p_questions[i], p_tenant);
        insert into public.question_set_item (set_id, question_id, position) values (new_id, qid, i);
    end loop;
    return new_id;
end;
$$;

-- Save a whole set from the editor in one transaction.
--   {id?, tenant_id, title, folder, description,
--    questions: [{id?, text, topic, parts: [{id?, prompt, answer_type, choices, key, solution, points}]}]}
-- Questions and parts with an id are updated, without one inserted, missing
-- ones deleted. Keys may be incomplete here; create_task() refuses those.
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
begin
    if sid is null then
        insert into public.question_set (tenant_id, owner_id, title, folder, description)
        values ((p ->> 'tenant_id')::bigint, auth.uid(), btrim(p ->> 'title'),
                nullif(btrim(p ->> 'folder'), ''), nullif(btrim(p ->> 'description'), ''))
        returning id, tenant_id into sid, tid;
    else
        update public.question_set
        set title = btrim(p ->> 'title'),
            folder = nullif(btrim(p ->> 'folder'), ''),
            description = nullif(btrim(p ->> 'description'), ''),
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

create or replace function public.delete_set(p_set bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
    if not public.owns_set(p_set) then
        raise exception 'set not found';
    end if;
    delete from public.question
    where id in (select question_id from public.question_set_item where set_id = p_set)
      and owner_id = auth.uid();
    delete from public.question_set where id = p_set;
end;
$$;

-- ---------------------------------------------------------------------------
-- Groups
-- ---------------------------------------------------------------------------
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
    insert into public.group_member (group_id, user_id, role, subject)
    values (gid, auth.uid(), 'teacher', nullif(btrim(p_subject), ''));
    return gid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Class logins: accounts without a private email address
-- ---------------------------------------------------------------------------
-- A class login signs in with a user name and a password the teacher hands
-- out. Under the hood it is an email account on a domain nobody owns
-- (<name>@students.mindswipe), so the normal sign-in works and no real
-- address is ever stored. Keep the domain in step with frontend/src/auth.ts.

create or replace function public.random_code(n int)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
    alphabet text := 'abcdefghjkmnpqrstuvwxyz23456789';
    b bytea := extensions.gen_random_bytes(n);
    v_out text := '';
begin
    for i in 0 .. n - 1 loop
        v_out := v_out || substr(alphabet, 1 + get_byte(b, i) % length(alphabet), 1);
    end loop;
    return v_out;
end;
$$;

create or replace function public.login_name_base(p_name text)
returns text language sql immutable set search_path = '' as $$
    select coalesce(nullif(left(regexp_replace(
        replace(translate(lower(split_part(btrim(coalesce(p_name, '')), ' ', 1)),
                          'äöüáàâéèêíìîóòôúùûçñ', 'aouaaaeeeiiiooouuucn'), 'ß', 'ss'),
        '[^a-z]', '', 'g'), 10), ''), 'student');
$$;

-- Give a student a login, or a new password. Returns {user_id, username, password}.
-- Refuses accounts that sign in with their own email address.
create or replace function public.issue_login(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    u auth.users;
    nm text;
    uname text;
    mail text;
    pw text := public.random_code(8);
begin
    if not exists (
        select 1 from public.membership staff
        join public.membership m on m.tenant_id = staff.tenant_id
        where staff.user_id = auth.uid() and staff.role in ('teacher', 'tenant_admin')
          and m.user_id = p_user and m.role = 'student'
    ) then
        raise exception 'not your student';
    end if;
    select * into u from auth.users where id = p_user for update;
    if u.email is not null and u.email not like '%@students.mindswipe' then
        raise exception 'this student signs in with their own account';
    end if;

    if u.email is null then
        select m.display_name into nm from public.membership m where m.user_id = p_user limit 1;
        loop
            uname := public.login_name_base(nm) || (1000 + floor(random() * 9000))::int;
            mail := uname || '@students.mindswipe';
            exit when not exists (select 1 from auth.users x where x.email = mail);
        end loop;
    else
        mail := u.email;
        uname := split_part(mail, '@', 1);
    end if;

    update auth.users set
        email = mail,
        encrypted_password = extensions.crypt(pw, extensions.gen_salt('bf')),
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        is_anonymous = false,
        raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
            || '{"provider":"email","providers":["email"],"class_login":true}'::jsonb,
        confirmation_token = coalesce(confirmation_token, ''),
        recovery_token = coalesce(recovery_token, ''),
        email_change_token_new = coalesce(email_change_token_new, ''),
        email_change = coalesce(email_change, ''),
        email_change_token_current = coalesce(email_change_token_current, ''),
        phone_change = coalesce(phone_change, ''),
        phone_change_token = coalesce(phone_change_token, ''),
        reauthentication_token = coalesce(reauthentication_token, ''),
        updated_at = now()
    where id = p_user;

    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (p_user::text, p_user,
            jsonb_build_object('sub', p_user::text, 'email', mail, 'email_verified', true),
            'email', now(), now())
    on conflict (provider_id, provider) do update set identity_data = excluded.identity_data;

    -- Signed-in devices of this student keep their session until it expires;
    -- a new password only affects the next sign-in.
    return jsonb_build_object('user_id', p_user, 'username', uname, 'password', pw);
end;
$$;

-- A new student in a group, with a login. Returns {user_id, username, password, name}.
create or replace function public.add_student(p_group bigint, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    g public.learning_group;
    uid uuid := gen_random_uuid();
    creds jsonb;
begin
    select * into g from public.learning_group where id = p_group;
    if not found or not public.teaches_group(p_group) then
        raise exception 'not your group';
    end if;
    if coalesce(btrim(p_name), '') = '' or char_length(p_name) > 80 then
        raise exception 'a student needs a name (at most 80 characters)';
    end if;

    insert into auth.users (
        instance_id, id, aud, role, is_anonymous, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
        '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', false,
        now(), now(), '{}'::jsonb, '{}'::jsonb, '', '', '', '', '', '', '', ''
    );
    insert into public.membership (user_id, tenant_id, role, display_name)
    values (uid, g.tenant_id, 'student', btrim(p_name));
    insert into public.group_member (group_id, user_id, role)
    values (p_group, uid, 'student');

    creds := public.issue_login(uid);
    return creds || jsonb_build_object('name', btrim(p_name));
end;
$$;

-- The students of a group with their class login name, for the teacher.
-- has_own_account: signs in with their own email; the teacher can't reset it.
create or replace function public.group_roster(p_group bigint)
returns table (user_id uuid, name text, username text, has_own_account boolean)
language sql stable security definer set search_path = '' as $$
    select gm.user_id,
           coalesce(m.display_name, 'Student'),
           case when u.email like '%@students.mindswipe' then split_part(u.email, '@', 1) end,
           u.email is not null and u.email not like '%@students.mindswipe'
    from public.group_member gm
    join public.learning_group g on g.id = gm.group_id
    left join public.membership m on m.user_id = gm.user_id and m.tenant_id = g.tenant_id
    left join auth.users u on u.id = gm.user_id
    where gm.group_id = p_group and gm.role = 'student' and public.teaches_group(p_group)
    order by m.display_name;
$$;
revoke execute on function public.group_roster(bigint) from public, anon;
grant execute on function public.group_roster(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------

-- Hand a set to a group. Snapshots the questions (keys go to task_key).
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

    insert into public.task (tenant_id, group_id, set_id, created_by, title, kind,
                             starts_at, due_at, content)
    values (g.tenant_id, p_group, p_set, auth.uid(),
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
                'choices', case when pt.answer_type = 'number' then '[]'::jsonb else pt.choices end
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

-- The caller's answered parts of one task, with verdict, points and solution.
-- The only way a student ever sees a key: after answering that part.
create or replace function public.my_task_feedback(p_task bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'part_id', a.part_id,
        'response', a.response,
        'correct', public.part_correct(k.answer_type, k.key, a.response),
        'earned', coalesce(o.points,
                           case when public.part_correct(k.answer_type, k.key, a.response)
                                then k.points else 0 end),
        'points', k.points,
        'key', case when k.answer_type = 'number' then k.key -> 'value' else k.key -> 'correct' end,
        'solution', k.solution
    ) order by k.question_no, k.label), '[]'::jsonb)
    from public.task_answer a
    join public.task t on t.id = a.task_id
    join public.task_key k on k.task_id = a.task_id and k.part_id = a.part_id
    left join public.task_override o
           on o.task_id = a.task_id and o.part_id = a.part_id and o.user_id = a.user_id
    where a.task_id = p_task and a.user_id = auth.uid()
      and public.in_group(t.group_id);
$$;

-- Answer some parts of a task: [{part_id, response}]. The first answer to a
-- part counts; repeats are ignored. Returns my_task_feedback().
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
    if not found or not public.in_group(t.group_id) or t.starts_at > now() then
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

-- RPCs are for signed-in users only.
revoke execute on function public.clone_set(bigint, bigint)            from public, anon;
revoke execute on function public.refresh_clone(bigint)                from public, anon;
revoke execute on function public.set_from_questions(bigint, text, bigint[]) from public, anon;
revoke execute on function public.save_set(jsonb)                      from public, anon;
revoke execute on function public.delete_set(bigint)                   from public, anon;
revoke execute on function public.copy_question(bigint, bigint)        from public, anon;
revoke execute on function public.copy_set_items(bigint, bigint, bigint) from public, anon;
revoke execute on function public.create_group(bigint, text, text, text) from public, anon;
revoke execute on function public.issue_login(uuid)                    from public, anon;
revoke execute on function public.add_student(bigint, text)            from public, anon;
revoke execute on function public.random_code(int)                     from public, anon, authenticated;
revoke execute on function public.create_task(bigint, bigint, text, text, timestamptz, timestamptz) from public, anon;
revoke execute on function public.my_task_feedback(bigint)             from public, anon;
revoke execute on function public.submit_answers(bigint, jsonb)        from public, anon;

grant execute on function public.clone_set(bigint, bigint)            to authenticated;
grant execute on function public.refresh_clone(bigint)                to authenticated;
grant execute on function public.set_from_questions(bigint, text, bigint[]) to authenticated;
grant execute on function public.save_set(jsonb)                      to authenticated;
grant execute on function public.delete_set(bigint)                   to authenticated;
grant execute on function public.copy_question(bigint, bigint)        to authenticated;
grant execute on function public.copy_set_items(bigint, bigint, bigint) to authenticated;
grant execute on function public.create_group(bigint, text, text, text) to authenticated;
grant execute on function public.issue_login(uuid)                    to authenticated;
grant execute on function public.add_student(bigint, text)            to authenticated;
grant execute on function public.create_task(bigint, bigint, text, text, timestamptz, timestamptz) to authenticated;
grant execute on function public.my_task_feedback(bigint)             to authenticated;
grant execute on function public.submit_answers(bigint, jsonb)        to authenticated;

notify pgrst, 'reload schema';
