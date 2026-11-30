-- Phase 3 demo: our course packs, Ms. Schmidt's library, tasks in 7A and 7B
-- with made-up answers. Needs migration 0019 and the Lincoln seeds. Made-up
-- names only. Re-runnable: does nothing if the "Math 8" pack exists.
--
--   ssh dev1-u26 "docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres" < supabase/seed/0020_classroom_demo.sql
--
-- Then take a new demo snapshot (docs/DEMO.md) so a reset keeps this data.

\set ON_ERROR_STOP on
begin;

-- A question with its parts: [{prompt, type, choices, key, solution, points}]
create or replace function pg_temp.q(p_set bigint, p_pos int, p_text text, p_topic text, p_parts jsonb)
returns bigint language plpgsql as $$
declare
    qid bigint;
    pt jsonb;
    n int := 0;
begin
    insert into public.question (tenant_id, owner_id, text, topic)
    select tenant_id, null, p_text, p_topic from public.question_set where id = p_set
    returning id into qid;
    for pt in select * from jsonb_array_elements(p_parts) loop
        n := n + 1;
        insert into public.question_part (question_id, position, prompt, answer_type, choices, key, solution, points)
        values (qid, n, coalesce(pt ->> 'prompt', ''), coalesce(pt ->> 'type', 'number'),
                coalesce(pt -> 'choices', '[]'), pt -> 'key', pt ->> 'solution',
                coalesce((pt ->> 'points')::int, 1));
    end loop;
    insert into public.question_set_item (set_id, question_id, position) values (p_set, qid, p_pos);
    return qid;
end;
$$;

create or replace function pg_temp.num(p text, k text, pts int default 1, sol text default null)
returns jsonb language sql as $$
    select jsonb_build_object('prompt', p, 'type', 'number', 'key', jsonb_build_object('value', k),
                              'points', pts, 'solution', sol);
$$;

-- Made-up answers: each student gets a steady skill level from their id.
create or replace function pg_temp.answer_task(p_task bigint, p_skip int, p_parts_max int, p_days_ago int)
returns void language plpgsql as $$
declare
    st record;
    k record;
    skill float;
    n int;
    resp jsonb;
    wrong text;
begin
    for st in
        select gm.user_id, row_number() over (order by m.display_name) as rn
        from public.task t
        join public.group_member gm on gm.group_id = t.group_id and gm.role = 'student'
        join public.membership m on m.user_id = gm.user_id
        where t.id = p_task
          and m.display_name not in ('Alex', 'Sam')   -- the personas start fresh
    loop
        continue when st.rn % 7 < p_skip;             -- some have not started
        skill := 0.3 + (('x' || substr(md5(st.user_id::text), 1, 4))::bit(16)::int % 60) / 100.0;
        n := 0;
        for k in select * from public.task_key where task_id = p_task order by question_no, label loop
            n := n + 1;
            exit when n > p_parts_max - (st.rn % 3);
            if k.answer_type = 'number' then
                wrong := trim_scale(public.parse_number(k.key ->> 'value') + 1 + st.rn % 4)::text;
                resp := jsonb_build_object('value',
                    case when random() < skill then k.key ->> 'value' else wrong end);
            else
                resp := jsonb_build_object('choices', case when random() < skill then k.key -> 'correct'
                    else (select jsonb_agg(c ->> 'id') from (
                        select c from jsonb_array_elements(
                            (select q -> 'parts' from public.task t,
                                    jsonb_array_elements(t.content -> 'questions') q
                             where t.id = p_task and (q ->> 'no')::int = k.question_no
                             limit 1)) p,
                            jsonb_array_elements(p -> 'choices') c
                        where p ->> 'id' = k.part_id::text
                          and not (k.key -> 'correct') ? (c ->> 'id')
                        limit 1) x) end);
            end if;
            insert into public.task_answer (task_id, part_id, user_id, response, created_at)
            values (p_task, k.part_id, st.user_id, resp,
                    now() - make_interval(days => p_days_ago) + make_interval(mins => (st.rn * 7 + n)::int))
            on conflict do nothing;
        end loop;
    end loop;
end;
$$;

do $seed$
declare
    provider bigint := (select id from public.tenant where slug = 'mindswipe');
    lincoln bigint := (select id from public.tenant where slug = 'lincoln');
    teacher uuid := 'a1a1a1a1-0000-0000-0000-000000000001';
    g7a bigint := (select id from public.learning_group where tenant_id = lincoln and name = '7A');
    g7b bigint := (select id from public.learning_group where tenant_id = lincoln and name = '7B');
    m8 bigint;
    m7 bigint;
    s bigint;
    lin_basics bigint;
    fractions bigint;
    my_fractions bigint;
    my_lin bigint;
    t bigint;
begin
    if exists (select 1 from public.pack where title = 'Math 8') then
        raise notice 'classroom demo already seeded';
        return;
    end if;
    if g7a is null or g7b is null then
        raise exception 'run seed/0010_classes_demo.sql first';
    end if;

    update public.tenant_config set flags = flags || '{"classroom": true}' where tenant_id = lincoln;

    -- ---------------------------------------------------------------- Math 8
    insert into public.pack (tenant_id, title, description, published)
    values (provider, 'Math 8', 'Course pack for year 8.', true) returning id into m8;

    insert into public.question_set (tenant_id, owner_id, pack_id, folder, title)
    values (provider, null, m8, 'Linear equations', 'Linear equations: basics') returning id into lin_basics;
    perform pg_temp.q(lin_basics, 1, 'A phone plan costs 5 € a month and 0.10 € a minute.', 'Linear equations',
        jsonb_build_array(pg_temp.num('Cost of 30 minutes in €?', '8', 1, '$5 + 30 \cdot 0{,}10 = 8$'),
                          pg_temp.num('How many minutes can you call for 12 €?', '70', 2, '$5 + 0{,}10x = 12$, so $x = 70$.')));
    perform pg_temp.q(lin_basics, 2, 'Solve $3x + 4 = 19$.', 'Linear equations',
        jsonb_build_array(pg_temp.num('$x$ = ?', '5', 1, '$3x = 15$')));
    perform pg_temp.q(lin_basics, 3, 'A rectangle has a perimeter of 26 cm. It is 3 cm longer than it is wide.', 'Linear equations',
        jsonb_build_array(pg_temp.num('Width in cm?', '5', 2, '$2w + 2(w + 3) = 26$, so $w = 5$.'),
                          pg_temp.num('Area in cm²?', '40', 1, '$5 \cdot 8 = 40$')));
    perform pg_temp.q(lin_basics, 4, 'Solve $\frac{x}{2} - 3 = 4$.', 'Linear equations',
        jsonb_build_array(pg_temp.num('$x$ = ?', '14')));

    insert into public.question_set (tenant_id, owner_id, pack_id, folder, title)
    values (provider, null, m8, 'Linear equations', 'Linear equations: stretch') returning id into s;
    perform pg_temp.q(s, 1, 'Solve $2(x - 3) = 5x + 9$.', 'Linear equations',
        jsonb_build_array(pg_temp.num('$x$ = ?', '-5', 2, '$2x - 6 = 5x + 9$, so $-3x = 15$.')));
    perform pg_temp.q(s, 2, 'Two numbers add up to 40. One is 3 times the other.', 'Linear equations',
        jsonb_build_array(pg_temp.num('Smaller number?', '10'), pg_temp.num('Larger number?', '30')));
    perform pg_temp.q(s, 3, 'Which equation has the solution $x = 2$?', 'Linear equations',
        jsonb_build_array(jsonb_build_object('prompt', '', 'type', 'single', 'points', 1,
            'choices', '[{"id":"c1","text":"$3x - 1 = 5$"},{"id":"c2","text":"$2x + 2 = 4$"},{"id":"c3","text":"$x - 2 = 2$"}]'::jsonb,
            'key', '{"correct":["c1"]}'::jsonb, 'solution', '$3 \cdot 2 - 1 = 5$')));

    insert into public.question_set (tenant_id, owner_id, pack_id, folder, title)
    values (provider, null, m8, 'Fractions', 'Fractions: warm-up') returning id into fractions;
    perform pg_temp.q(fractions, 1, 'Calculate $\frac34 + \frac18$.', 'Fractions',
        jsonb_build_array(pg_temp.num('Result as a fraction', '7/8', 1, '$\frac34 = \frac68$'),
                          pg_temp.num('Result as a decimal', '0.875')));
    perform pg_temp.q(fractions, 2, 'Which is larger?', 'Fractions',
        jsonb_build_array(jsonb_build_object('prompt', '', 'type', 'single', 'points', 1,
            'choices', '[{"id":"c1","text":"$\\frac23$"},{"id":"c2","text":"$\\frac35$"}]'::jsonb,
            'key', '{"correct":["c1"]}'::jsonb, 'solution', '$\frac23 = \frac{10}{15}$ and $\frac35 = \frac{9}{15}$')));
    perform pg_temp.q(fractions, 3, 'Calculate $\frac23 \cdot \frac{9}{10}$.', 'Fractions',
        jsonb_build_array(pg_temp.num('Result, fully reduced', '3/5', 1, '$\frac{18}{30} = \frac35$')));
    perform pg_temp.q(fractions, 4, 'Which of these are equal to $\frac12$?', 'Fractions',
        jsonb_build_array(jsonb_build_object('prompt', 'Choose all that apply', 'type', 'multiple', 'points', 2,
            'choices', '[{"id":"c1","text":"$\\frac24$"},{"id":"c2","text":"$0{,}5$"},{"id":"c3","text":"$\\frac35$"},{"id":"c4","text":"$\\frac{5}{10}$"}]'::jsonb,
            'key', '{"correct":["c1","c2","c4"]}'::jsonb)));

    insert into public.question_set (tenant_id, owner_id, pack_id, folder, title)
    values (provider, null, m8, 'Percentages', 'Percentages: basics') returning id into s;
    perform pg_temp.q(s, 1, 'A jacket costs 80 €. It is reduced by 25 %.', 'Percentages',
        jsonb_build_array(pg_temp.num('Discount in €?', '20'), pg_temp.num('New price in €?', '60')));
    perform pg_temp.q(s, 2, '15 of 60 students walk to school.', 'Percentages',
        jsonb_build_array(pg_temp.num('What percentage is that?', '25', 1, '$\frac{15}{60} = 0{,}25$')));
    perform pg_temp.q(s, 3, 'A price rises from 50 € to 56 €.', 'Percentages',
        jsonb_build_array(pg_temp.num('Increase in percent?', '12', 2, '$\frac{6}{50} = 0{,}12$')));

    -- ---------------------------------------------------------------- Math 7
    insert into public.pack (tenant_id, title, description, published)
    values (provider, 'Math 7', 'Course pack for year 7.', true) returning id into m7;
    insert into public.question_set (tenant_id, owner_id, pack_id, folder, title)
    values (provider, null, m7, 'Negative numbers', 'Negative numbers: warm-up') returning id into s;
    perform pg_temp.q(s, 1, 'Calculate.', 'Negative numbers',
        jsonb_build_array(pg_temp.num('$-7 + 12$', '5'), pg_temp.num('$-3 \cdot (-4)$', '12'),
                          pg_temp.num('$-20 : 5$', '-4')));
    perform pg_temp.q(s, 2, 'At night it is $-5$ °C. By noon it is 8 degrees warmer.', 'Negative numbers',
        jsonb_build_array(pg_temp.num('Temperature at noon in °C?', '3')));

    -- ------------------------------------------- Ms. Schmidt's library + tasks
    perform set_config('request.jwt.claims',
        json_build_object('sub', teacher, 'role', 'authenticated')::text, true);

    my_fractions := public.clone_set(fractions, lincoln);
    my_lin := public.clone_set(lin_basics, lincoln);

    -- A later fix to the template, so the copy shows "update available".
    update public.question_part set solution = '$3x = 19 - 4 = 15$, so $x = 5$.'
    where question_id = (select question_id from public.question_set_item where set_id = lin_basics and position = 2);

    t := public.create_task(my_fractions, g7a, 'in_class', null, now() - interval '8 days');
    perform pg_temp.answer_task(t, 1, 99, 8);
    t := public.create_task(my_fractions, g7b, 'in_class', null, now() - interval '6 days');
    perform pg_temp.answer_task(t, 1, 99, 6);
    t := public.create_task(my_lin, g7a, 'homework', null, now() - interval '2 days', now() + interval '2 days');
    perform pg_temp.answer_task(t, 3, 4, 1);

    insert into public.group_note (group_id, user_id, body)
    values (g7a, teacher, 'Revisit fractions before the next test.');

    perform set_config('request.jwt.claims', null, true);
end $seed$;

select p.title as pack, s.folder, s.title, count(i.*) as questions
from public.question_set s join public.pack p on p.id = s.pack_id
left join public.question_set_item i on i.set_id = s.id
group by 1, 2, 3 order by 1, 2, 3;

select t.title, g.name, o.started, o.finished, o.students
from public.task t join public.learning_group g on g.id = t.group_id
join public.task_overview o on o.task_id = t.id order by t.id;

commit;
