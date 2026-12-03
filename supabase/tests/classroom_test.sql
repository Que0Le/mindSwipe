-- Tests the classroom (migrations 0019-0030). Writes nothing: it ends in rollback.
--
--   npm run test:db
--
-- Brings its own schools and people (below), so it runs on any dataset.
begin;

-- ---------------------------------------------------------------------------
-- Test schools and people
--   a provider with templates, a school, and another school;
--   a teacher and Alex (a student who signs in with his own email address)
--   at the school, a teacher at the other school.
-- ---------------------------------------------------------------------------
insert into public.tenant (kind, name, slug) values
    ('provider', 'Test provider', 'test-provider'),
    ('paid', 'Test school', 'test-school'),
    ('private', 'Other test school', 'test-other');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'teacher@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'alex@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'other@test.invalid', now(), now());
insert into public.membership (tenant_id, user_id, role, display_name) values
    ((select id from public.tenant where slug = 'test-school'), 'ee000000-0000-0000-0000-000000000001', 'teacher', 'Ms. Test'),
    ((select id from public.tenant where slug = 'test-school'), 'ee000000-0000-0000-0000-000000000002', 'student', 'Alex Test'),
    ((select id from public.tenant where slug = 'test-other'), 'ee000000-0000-0000-0000-000000000003', 'teacher', 'Mr. Other');

-- ---------------------------------------------------------------------------
-- Checking answers
-- ---------------------------------------------------------------------------
do $$
declare
    bad text;
begin
    select string_agg(format('%L -> %s (want %s)', t, public.parse_number(t), want), '; ')
    into bad
    from (values
        ('5', 5), ('-5', -5), ('−5', -5), (' 7 ', 7), ('+3', 3),
        ('0,5', 0.5), ('0.5', 0.5), ('.5', 0.5), (',5', 0.5), ('1/2', 0.5), ('-1/2', -0.5),
        ('1 1/2', 1.5), ('\frac{1}{2}', 0.5), ('\dfrac{3}{4}', 0.75), ('\frac12', 0.5),
        ('$0{,}875$', 0.875), ('1.000,5', 1000.5), ('1.000.000', 1000000),
        ('1,000.5', 1000.5), ('1 000', 1000), ('1.500', 1.5), ('1,500', 1.5),
        ('0,875', 0.875), ('7/8', 0.875)
    ) as v(t, want)
    where public.parse_number(t) is distinct from want::numeric;
    assert bad is null, bad;

    select string_agg(format('%L', t), ', ') into bad
    from (values ('abc'), (''), ('1/0'), ('1,2,3'), ('5 cm'), ('x=5'), (null)) as v(t)
    where public.parse_number(t) is not null;
    assert bad is null, 'should not parse: ' || bad;

    assert public.part_correct('number', '{"value":"1/2"}', '{"value":"0,5"}');
    assert public.part_correct('number', '{"value":"0.875"}', '{"value":"7/8"}');
    assert not public.part_correct('number', '{"value":"1/3"}', '{"value":"0.33"}');
    assert public.part_correct('number', '{"value":"1/3","tolerance":"0.01"}', '{"value":"0,33"}');
    assert not public.part_correct('number', '{"value":"8"}', '{"value":""}');
    assert public.part_correct('choice', '{"correct":["c2"]}', '{"choices":["c2"]}');
    assert not public.part_correct('choice', '{"correct":["c1","c3"]}', '{"choices":["c1"]}');
    assert public.part_correct('choice', '{"correct":["c1","c3"]}', '{"choices":["c3","c1"]}');
    assert not public.part_correct('choice', '{"correct":["c2"]}', '{"choices":[]}');
    assert public.part_correct('single', '{"correct":["c2"]}', '{"choices":["c2"]}'), 'old name';
    assert not public.key_is_complete('number', '{"value":""}');
    assert public.key_is_complete('choice', '{"correct":["c1"]}');

    -- text: exact, but not about invisible spaces, umlaut encoding or case
    assert public.part_correct('text', '{"accepted":["Pythagoras","Satz des Pythagoras"]}', '{"value":"  satz des   PYTHAGORAS "}');
    assert public.part_correct('text', '{"accepted":["Ja"]}', '{"value":"ja"}');
    assert not public.part_correct('text', '{"accepted":["Ja"],"match_case":true}', '{"value":"ja"}');
    assert public.part_correct('text', '{"accepted":["Ja"],"match_case":true}', '{"value":"Ja"}');
    assert public.part_correct('text', '{"accepted":["Lösung"]}', jsonb_build_object('value', normalize('lösung', nfd)));
    assert not public.part_correct('text', '{"accepted":["Pythagoras"]}', '{"value":"Pytagoras"}');
    assert not public.part_correct('text', '{"accepted":["5"]}', '{"value":"5,0"}'), 'text is not a number';
    assert not public.part_correct('text', '{"accepted":[""]}', '{"value":" "}');
    assert public.key_is_complete('text', '{"accepted":["ja"]}');
    assert not public.key_is_complete('text', '{"accepted":[" "]}');
    assert not public.key_is_complete('text', '{"accepted":[]}');
end $$;

-- ---------------------------------------------------------------------------
-- A published template (written as the owner, like our seed)
-- ---------------------------------------------------------------------------
create temp table ids (k text primary key, v text);
grant select, insert, update on ids to authenticated;

with p as (
    insert into public.pack (tenant_id, title, published)
    select id, 'Test pack', true from public.tenant where slug = 'test-provider'
    returning id, tenant_id
), s as (
    insert into public.question_set (tenant_id, owner_id, pack_id, folder, title)
    select tenant_id, null, id, 'Fractions', 'Template set' from p
    returning id, tenant_id
), q as (
    insert into public.question (tenant_id, owner_id, text, topic)
    select tenant_id, null, 'Calculate $\frac34 + \frac18$.', 'Fractions' from s
    returning id
), parts as (
    insert into public.question_part (question_id, position, prompt, answer_type, choices, key, solution, points)
    select q.id, v.pos, v.prompt, v.kind, v.choices::jsonb, v.key::jsonb, v.sol, v.pts
    from q, (values
        (1, 'As a fraction', 'number', '[]', '{"value":"7/8"}', 'Common denominator 8.', 1),
        (2, 'Which is larger?', 'choice', '[{"id":"c1","text":"2/3"},{"id":"c2","text":"3/5"}]',
            '{"correct":["c1"]}', null, 2)
    ) as v(pos, prompt, kind, choices, key, sol, pts)
    returning question_id
)
insert into ids
select 'template', s.id::text from s
union all select 'template_q', (select distinct question_id::text from parts);

insert into public.question_set_item (set_id, question_id, position)
select (select v::bigint from ids where k = 'template'), (select v::bigint from ids where k = 'template_q'), 1;

insert into ids values ('tenant', (select id::text from public.tenant where slug = 'test-school'));

-- A colleague at the same school, to test co-teaching.
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'c0c0c0c0-0000-0000-0000-00000000c0c0',
        'authenticated', 'authenticated', 'colleague@test.invalid', now(), now());
insert into public.membership (tenant_id, user_id, role, display_name)
values ((select v::bigint from ids where k = 'tenant'), 'c0c0c0c0-0000-0000-0000-00000000c0c0', 'teacher', 'Mr. Test');

-- ---------------------------------------------------------------------------
-- Teacher: library, groups, students, tasks
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
declare
    tenant bigint := (select v::bigint from ids where k = 'tenant');
    tpl bigint := (select v::bigint from ids where k = 'template');
    mine bigint;
    own bigint;
    basket bigint;
    g bigint;
    g2 bigint;
    creds jsonb;
    t bigint;
    later bigint;

begin
    -- templates are visible, keys included, but not editable
    assert (select count(*) from public.question_part p
            join public.question_set_item i on i.question_id = p.question_id
            where i.set_id = tpl) = 2, 'teacher should see the template parts';
    update public.question set text = 'hacked' where id = (select v::bigint from ids where k = 'template_q');
    assert (select text from public.question where id = (select v::bigint from ids where k = 'template_q'))
           <> 'hacked', 'teacher edited a template';

    -- clone: an independent copy that remembers the template version
    mine := public.clone_set(tpl, tenant);
    assert (select cloned_from from public.question_set where id = mine) = tpl;
    assert (select count(*) from public.question_set_item where set_id = mine) = 1;
    assert (select q.owner_id from public.question q
            join public.question_set_item i on i.question_id = q.id where i.set_id = mine)
           = auth.uid(), 'clone must own its questions';

    -- save_set: create, then update one part and drop another
    own := public.save_set(jsonb_build_object(
        'tenant_id', tenant, 'title', 'My set', 'folder', 'Linear equations',
        'tags', '[" Klasse  7 ", "klasse 7", "", "Wiederholung"]'::jsonb,
        'questions', jsonb_build_array(
            jsonb_build_object('text', 'A phone plan costs 5 € a month and 0.10 € a minute.',
                               'topic', 'Linear equations',
                               'parts', jsonb_build_array(
                jsonb_build_object('prompt', 'Cost of 30 minutes?', 'answer_type', 'number',
                                   'key', '{"value":"8"}'::jsonb, 'points', 1),
                jsonb_build_object('prompt', 'Minutes for 12 €?', 'answer_type', 'number',
                                   'key', '{"value":"70"}'::jsonb, 'points', 2))),
            jsonb_build_object('text', 'Solve $3x + 4 = 19$.', 'parts', jsonb_build_array(
                jsonb_build_object('prompt', 'x = ?', 'answer_type', 'number', 'key', '{"value":""}'::jsonb))))));
    assert (select count(*) from public.question_set_item where set_id = own) = 2;
    insert into ids values ('own', own::text);
    -- tags: trimmed, the same tag once (case aside), empty ones dropped
    assert (select tags from public.question_set where id = own) = array['Klasse 7', 'Wiederholung'],
        (select tags::text from public.question_set where id = own);
    assert cardinality(public.clean_tags((select jsonb_agg('t' || i) from generate_series(1, 30) i))) = 20;
    assert public.clean_tags(null) = '{}';

    -- a part without a key blocks assigning
    g := public.create_group(tenant, 'Test 8a', 'class', 'Maths');
    insert into ids values ('group', g::text);
    begin
        perform public.create_task(own, g, 'in_class', null);
        assert false, 'assigned a set with a missing key';
    exception when others then
        assert sqlerrm like '%2a has no answer%', sqlerrm;
    end;

    -- fill the key through save_set (keeping ids)
    perform public.save_set((
        select jsonb_build_object('id', own, 'title', 'My set', 'folder', 'Linear equations',
            'questions', jsonb_agg(jsonb_build_object('id', q.id, 'text', q.text, 'parts',
                (select jsonb_agg(jsonb_build_object('id', p.id, 'prompt', p.prompt,
                        'answer_type', p.answer_type, 'points', p.points,
                        'key', case when p.key ->> 'value' = '' then '{"value":"5"}'::jsonb else p.key end)
                        order by p.position)
                 from public.question_part p where p.question_id = q.id)) order by i.position))
        from public.question_set_item i join public.question q on q.id = i.question_id
        where i.set_id = own));
    assert (select count(*) from public.question_set_item where set_id = own) = 2, 'kept both questions';

    -- basket: copy picked questions into a new set
    basket := public.set_from_questions(tenant, 'Picked',
        array[(select v::bigint from ids where k = 'template_q')]);
    assert (select count(*) from public.question_set_item where set_id = basket) = 1;
    -- and into a list I already have: at the end, as a copy (0025)
    assert public.add_to_set(basket, array[(select v::bigint from ids where k = 'template_q')]) = 1;
    assert (select count(*) from public.question_set_item where set_id = basket) = 2, 'not added';
    assert (select max(position) from public.question_set_item where set_id = basket) = 2, 'not at the end';
    assert (select question_id from public.question_set_item where set_id = basket and position = 2)
           <> (select v::bigint from ids where k = 'template_q'), 'the template question itself was added';
    begin
        perform public.add_to_set((select v::bigint from ids where k = 'template'),
                                  array[(select v::bigint from ids where k = 'template_q')]);
        assert false, 'added to a template';
    exception when others then
        assert sqlerrm like '%not your list%', sqlerrm;
    end;

    -- students: a new login, and one in another group
    creds := public.add_student(g, 'Amélie Test');
    assert creds ->> 'username' like 'amelie____', creds::text;
    assert length(creds ->> 'password') = 8;
    insert into ids values ('student', creds ->> 'user_id');
    g2 := public.create_group(tenant, 'Test 8b', 'class', 'Maths');
    insert into ids values ('outsider', public.add_student(g2, 'Otto') ->> 'user_id');
    begin
        perform public.issue_login('ee000000-0000-0000-0000-000000000002');
        assert false, 'replaced the password of an email account';
    exception when others then
        assert sqlerrm like '%own account%', sqlerrm;
    end;
    -- a new password keeps the user name
    assert public.issue_login((creds ->> 'user_id')::uuid) ->> 'username' = creds ->> 'username';

    -- hand out: homework needs a date, then a task now and one for tomorrow
    begin
        perform public.create_task(own, g, 'homework', null);
        assert false, 'homework without a due date';
    exception when others then
        assert sqlerrm like '%due date%', sqlerrm;
    end;
    t := public.create_task(own, g, 'homework', null, null, now() + interval '3 days');
    later := public.create_task(mine, g, 'extra', 'Tomorrow', now() + interval '1 day');
    insert into ids values ('task', t::text), ('later', later::text);
    assert (select total_points from public.task where id = t) = 4;
    assert (select topics from public.task where id = t) = array['Linear equations'];
    assert (select count(*) from public.task_key where task_id = t) = 3;
    assert (select content::text from public.task where id = t) not like '%"key"%', 'key in content';

    -- editing the set afterwards does not change the task
    update public.question set text = 'changed' where id in
        (select question_id from public.question_set_item where set_id = own);
    assert (select content #>> '{questions,0,text}' from public.task where id = t) <> 'changed';

    -- notes are private to the teacher
    insert into public.group_note (group_id, body) values (g, 'Revisit fractions.');
end $$;

-- ---------------------------------------------------------------------------
-- Student: sees the task, never a key; the database grades
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims',
    json_build_object('sub', (select v from ids where k = 'student'), 'role', 'authenticated')::text,
    true) \g /dev/null
set local role authenticated;

do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
    p1 bigint;
    p2 bigint;
    p3 bigint;
    fb jsonb;
begin
    assert (select count(*) from public.task where id = t) = 1, 'student cannot see the task';
    assert (select count(*) from public.task where id = (select v::bigint from ids where k = 'later')) = 0,
           'student sees a task before it starts';
    assert (select count(*) from public.task_key) = 0, 'student can read keys';
    assert (select count(*) from public.question) = 0, 'student can read questions';
    assert (select count(*) from public.question_part) = 0, 'student can read question parts';
    assert (select count(*) from public.question_set) = 0, 'student can read sets';
    assert (select count(*) from public.group_note) = 0, 'student can read notes';
    assert (select count(*) from public.task_answer_score) = 0, 'student can read scores';

    select (content #>> '{questions,0,parts,0,id}')::bigint,
           (content #>> '{questions,0,parts,1,id}')::bigint,
           (content #>> '{questions,1,parts,0,id}')::bigint
    into p1, p2, p3 from public.task where id = t;

    fb := public.submit_answers(t, jsonb_build_array(
        jsonb_build_object('part_id', p1, 'response', jsonb_build_object('value', '8,0')),
        jsonb_build_object('part_id', p2, 'response', jsonb_build_object('value', '60'))));
    assert jsonb_array_length(fb) = 2, fb::text;
    assert (fb -> 0 ->> 'correct')::boolean and (fb -> 0 ->> 'earned')::numeric = 1, fb::text;
    assert not (fb -> 1 ->> 'correct')::boolean and fb -> 1 ->> 'key' = '70', fb::text;

    -- the first answer counts; a blank one is not an answer
    fb := public.submit_answers(t, jsonb_build_array(
        jsonb_build_object('part_id', p2, 'response', jsonb_build_object('value', '70')),
        jsonb_build_object('part_id', p3, 'response', jsonb_build_object('value', ' '))));
    assert jsonb_array_length(fb) = 2 and not (fb -> 1 ->> 'correct')::boolean, fb::text;

    begin
        perform public.submit_answers(t, '[{"part_id": -1, "response": {"value": "1"}}]');
        assert false, 'answered a part that is not in the task';
    exception when others then
        assert sqlerrm like '%unknown part%', sqlerrm;
    end;
    begin
        insert into public.task_answer (task_id, part_id, response) values (t, p3, '{"value":"5"}');
        assert false, 'inserted an answer directly';
    exception when insufficient_privilege then null;
    end;
end $$;

-- Someone from another group sees nothing and cannot answer.
reset role;
select set_config('request.jwt.claims',
    json_build_object('sub', (select v from ids where k = 'outsider'), 'role', 'authenticated')::text,
    true) \g /dev/null
set local role authenticated;

do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
begin
    assert (select count(*) from public.task where id = t) = 0, 'outsider sees the task';
    begin
        perform public.submit_answers(t, '[]');
        assert false, 'outsider submitted';
    exception when others then
        assert sqlerrm like '%task not found%', sqlerrm;
    end;
    assert public.my_task_feedback(t) = '[]'::jsonb;
end $$;

-- ---------------------------------------------------------------------------
-- Teacher: results without names, fix a key and everything is regraded
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
    o record;
begin
    select * into o from public.task_overview where task_id = t;
    assert o.students = 1 and o.parts = 3 and o.started = 1 and o.finished = 0, row_to_json(o)::text;
    assert o.earned = 1 and o.possible = 3, row_to_json(o)::text;

    update public.task_key set key = '{"value":"60"}' where task_id = t and label = '1b';
    select * into o from public.task_overview where task_id = t;
    assert o.earned = 3, 'regrade after fixing a key: ' || row_to_json(o)::text;
    assert (select correct from public.task_part_stats where task_id = t and label = '1b') = 1;

    -- the snapshot itself cannot be rewritten
    begin
        update public.task set content = '{}' where id = t;
        assert false, 'teacher rewrote task content';
    exception when insufficient_privilege then null;
    end;

    assert (select body from public.group_note
            where group_id = (select v::bigint from ids where k = 'group')) = 'Revisit fractions.';
    perform public.delete_set((select v::bigint from ids where k = 'own'));
    assert (select set_id from public.task where id = t) is null, 'task should outlive its set';
    assert (select count(*) from public.task_key where task_id = t) = 3;
end $$;

-- Editing a handed-out list (migration 0020): locked once answered.
do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
    later bigint := (select v::bigint from ids where k = 'later');
    payload jsonb;
begin
    payload := jsonb_build_object('title', 'Edited', 'questions',
        (select jsonb_agg(jsonb_build_object('id', q -> 'id', 'text', (q ->> 'text') || ' (edited)', 'parts',
            (select jsonb_agg(jsonb_build_object('id', pp -> 'id', 'prompt', pp ->> 'prompt',
                    'answer_type', pp ->> 'type', 'choices', pp -> 'choices', 'points', pp -> 'points',
                    'key', k.key, 'solution', 'new solution') order by ord)
             from jsonb_array_elements(q -> 'parts') with ordinality e(pp, ord)
             join public.task_key k on k.task_id = t and k.part_id = (pp ->> 'id')::bigint)) order by qo)
         from public.task, jsonb_array_elements(content -> 'questions') with ordinality x(q, qo)
         where id = t));

    -- answered: wording, keys and solutions may change
    perform public.edit_task(t, payload);
    assert (select title from public.task where id = t) = 'Edited';
    assert (select modified from public.task where id = t);
    assert (select content #>> '{questions,0,text}' from public.task where id = t) like '%(edited)';
    assert (select count(*) from public.task_key where task_id = t and solution = 'new solution') = 3;
    assert (select count(*) from public.task_answer where task_id = t) = 2, 'answers kept';

    -- ... but not the structure
    begin
        perform public.edit_task(t, jsonb_set(payload, '{questions,0,parts}',
            (payload #> '{questions,0,parts}') || '[{"prompt":"new","answer_type":"number","key":{"value":"1"},"points":1}]'));
        assert false, 'added a part to an answered list';
    exception when others then
        assert sqlerrm like '%students have answered%', sqlerrm;
    end;
    begin
        perform public.edit_task(t, jsonb_set(payload, '{questions,0,parts,0,answer_type}', '"choice"'));
        assert false, 'changed an answered part''s type';
    exception when others then
        null;  -- refused (by the lock or the type check)
    end;

    -- not answered yet: anything goes, new parts get new ids
    perform public.edit_task(later, '{"title":"Rebuilt","questions":[
        {"text":"Q1","parts":[{"prompt":"","answer_type":"number","key":{"value":"3"},"points":2},
                              {"prompt":"pick","answer_type":"choice","choices":[{"id":"c1","text":"x"},{"id":"c2","text":"y"}],
                               "key":{"correct":["c2"]},"points":1},
                              {"prompt":"name it","answer_type":"text","choices":[{"id":"c1","text":"x"}],
                               "key":{"accepted":["Pythagoras"]},"points":1}]}]}');
    assert (select total_points from public.task where id = later) = 4;
    assert (select string_agg(label, ',' order by label) from public.task_key where task_id = later) = '1a,1b,1c';
    assert (select count(distinct (p ->> 'id')) from public.task,
            jsonb_array_elements(content #> '{questions,0,parts}') p where id = later) = 3;
    assert (select content #> '{questions,0,parts,2,choices}' from public.task where id = later) = '[]'::jsonb,
        'a text part shows no choices';
    begin
        perform public.edit_task(later, '{"questions":[{"text":"Q","parts":[
            {"answer_type":"text","key":{"accepted":[" "]},"points":1}]}]}');
        assert false, 'a text part without an answer';
    exception when others then
        assert sqlerrm like '%no answer yet%', sqlerrm;
    end;

    -- remove a question: its keys and answers go, the rest is renumbered
    perform public.remove_task_question(t, 1);
    assert (select count(*) from public.task_key where task_id = t) = 1;
    assert (select label from public.task_key where task_id = t) = '1a';
    assert (select content #>> '{questions,0,no}' from public.task where id = t) = '1';
    assert (select count(*) from public.task_answer where task_id = t) = 0, 'answers of the removed question stay';
    begin
        perform public.remove_task_question(t, 1);
        assert false, 'removed the last question';
    exception when others then
        assert sqlerrm like '%at least one question%', sqlerrm;
    end;
end $$;

-- Members (migration 0021): add and remove people of the school.
do $$
declare
    g bigint := (select v::bigint from ids where k = 'group');
    stud uuid := (select v::uuid from ids where k = 'student');
    other uuid;
    colleague uuid;
begin
    assert (select count(*) from public.group_people(g) where role = 'teacher') = 1;
    assert (select role from public.group_people(g) where user_id = stud) = 'student';
    assert not exists (select 1 from public.addable_people(g) where user_id = stud), 'member listed as addable';

    -- a student of the school joins as a student, a teacher as a teacher
    select user_id into other from public.addable_people(g) where role = 'student' limit 1;
    perform public.add_group_member(g, other);
    assert (select role from public.group_people(g) where user_id = other) = 'student';
    colleague := 'c0c0c0c0-0000-0000-0000-00000000c0c0';
    assert (select role from public.addable_people(g) where user_id = colleague) = 'teacher';
    perform public.add_group_member(g, colleague);
    assert (select role from public.group_people(g) where user_id = colleague) = 'teacher';
    assert (select subjects from public.group_member where group_id = g and user_id = colleague)
           = (select subjects from public.group_member where group_id = g and user_id = auth.uid()),
           'co-teacher gets the subjects';
    perform public.remove_group_member(g, colleague);

    begin
        perform public.add_group_member(g, gen_random_uuid());
        assert false, 'added someone from another school';
    exception when others then
        assert sqlerrm like '%not at this school%', sqlerrm;
    end;

    perform public.remove_group_member(g, other);
    assert not exists (select 1 from public.group_people(g) where user_id = other);

    -- the last teacher cannot leave
    begin
        perform public.remove_group_member(g, auth.uid());
        assert false, 'removed the last teacher';
    exception when others then
        assert sqlerrm like '%at least one teacher%', sqlerrm;
    end;
end $$;

-- Archived: the teacher keeps it, students no longer see or answer it.
do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
begin
    update public.task set archived_at = now() where id = t;
    assert (select archived_at from public.task where id = t) is not null, 'teacher cannot archive';
end $$;

reset role;
select set_config('request.jwt.claims',
    json_build_object('sub', (select v from ids where k = 'student'), 'role', 'authenticated')::text,
    true) \g /dev/null
set local role authenticated;

do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
begin
    assert (select count(*) from public.task where id = t) = 0, 'student sees an archived list';
    begin
        perform public.submit_answers(t, '[]');
        assert false, 'answered an archived list';
    exception when others then
        assert sqlerrm like '%task not found%', sqlerrm;
    end;
    begin
        update public.task set archived_at = null where id = t;
    exception when insufficient_privilege then null;
    end;
end $$;

reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
begin
    assert (select archived_at from public.task where id = (select v::bigint from ids where k = 'task')) is not null,
           'a student restored the list';
    update public.task set archived_at = null where id = (select v::bigint from ids where k = 'task');
end $$;

-- Past its due date (plus 2 minutes' grace) a list takes no answers; moving
-- the due date later reopens it.
do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
begin
    insert into ids select 'starts', starts_at::text from public.task where id = t;
    insert into ids select 'due', due_at::text from public.task where id = t;
    update public.task set starts_at = now() - interval '2 days', due_at = now() - interval '1 hour' where id = t;
end $$;

reset role;
select set_config('request.jwt.claims',
    json_build_object('sub', (select v from ids where k = 'student'), 'role', 'authenticated')::text,
    true) \g /dev/null
set local role authenticated;
do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
begin
    assert (select count(*) from public.task where id = t) = 1, 'student no longer sees a closed list';
    begin
        perform public.submit_answers(t, '[]');
        assert false, 'answered a closed list';
    exception when others then
        assert sqlerrm like '%closed%', sqlerrm;
    end;
end $$;

reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
update public.task set due_at = now() - interval '1 minute'
where id = (select v::bigint from ids where k = 'task');

reset role;
select set_config('request.jwt.claims',
    json_build_object('sub', (select v from ids where k = 'student'), 'role', 'authenticated')::text,
    true) \g /dev/null
set local role authenticated;
do $$
begin
    perform public.submit_answers((select v::bigint from ids where k = 'task'), '[]');  -- within the grace
end $$;

reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
update public.task
set starts_at = (select v::timestamptz from ids where k = 'starts'),
    due_at = (select v::timestamptz from ids where k = 'due')
where id = (select v::bigint from ids where k = 'task');

-- New school year (0024): a new group continues the old one, with the chosen
-- students and copies of the chosen lists, not handed out.
reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
declare
    g bigint := (select v::bigint from ids where k = 'group');
    t bigint := (select v::bigint from ids where k = 'task');
    s uuid := (select v::uuid from ids where k = 'student');
    n bigint;
    c public.task;
begin
    perform public.rename_group(g, '7a', '2026/27');
    assert (select period from public.learning_group where id = g) = '2026/27';
    begin
        perform public.new_school_year(g, '  ', null, '{}', '{}', true);
        assert false, 'a new year without a name';
    exception when others then
        assert sqlerrm like '%needs a name%', sqlerrm;
    end;

    n := public.new_school_year(g, '8a', '2027/28', array[s], array[t], true);
    insert into ids values ('next', n::text);
    assert (select previous_id from public.learning_group where id = n) = g, 'not linked to last year';
    assert (select period from public.learning_group where id = n) = '2027/28';
    assert (select archived_at from public.learning_group where id = g) is not null, 'old group not archived';
    assert public.teaches_group(n), 'the teacher did not come along';
    assert (select count(*) from public.group_member where group_id = n and role = 'student') = 1, 'students';
    select * into c from public.task where group_id = n;
    assert c.starts_at is null and c.due_at is null, 'the copy is handed out';
    assert c.content = (select content from public.task where id = t), 'the copy differs';
    assert (select count(*) from public.task_key where task_id = c.id)
         = (select count(*) from public.task_key where task_id = t), 'keys not copied';
    assert (select count(*) from public.task_answer where task_id = c.id) = 0, 'answers copied';
    insert into ids values ('copy', c.id::text);
    -- readable: the old list is closed, not archived (it started at now(), the
    -- transaction's time, so its due date is one second later)
    assert (select archived_at is null and due_at <= now() + interval '1 second' from public.task where id = t),
           'old list not closed';
    begin
        perform public.new_school_year(g, '9a', null, '{}', '{}', true);
        assert false, 'a second new year from an archived group';
    exception when others then
        assert sqlerrm like '%archived%', sqlerrm;
    end;
end $$;

reset role;
select set_config('request.jwt.claims',
    json_build_object('sub', (select v from ids where k = 'student'), 'role', 'authenticated')::text,
    true) \g /dev/null
set local role authenticated;
do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
    c bigint := (select v::bigint from ids where k = 'copy');
begin
    assert (select count(*) from public.task where id = c) = 0, 'student sees a list not handed out';
    assert (select count(*) from public.task where id = t) = 1, 'student lost last year''s list';
    begin
        perform public.submit_answers(c, '[]');
        assert false, 'answered a list not handed out';
    exception when others then
        assert sqlerrm like '%task not found%', sqlerrm;
    end;
    begin
        perform public.submit_answers(t, '[]');
        assert false, 'answered in an archived group';
    exception when others then
        assert sqlerrm like '%closed%', sqlerrm;
    end;
end $$;

-- Hand out the copy; then the student sees it. Restore the old group.
reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
update public.task set starts_at = now() - interval '1 minute', due_at = now() + interval '1 day'
where id = (select v::bigint from ids where k = 'copy');
do $$
begin
    perform public.restore_group((select v::bigint from ids where k = 'group'));
    assert (select archived_at from public.learning_group where id = (select v::bigint from ids where k = 'group')) is null;
end $$;

reset role;
select set_config('request.jwt.claims',
    json_build_object('sub', (select v from ids where k = 'student'), 'role', 'authenticated')::text,
    true) \g /dev/null
set local role authenticated;
do $$
begin
    assert (select count(*) from public.task where id = (select v::bigint from ids where k = 'copy')) = 1,
           'student does not see the handed-out copy';
    perform public.submit_answers((select v::bigint from ids where k = 'copy'), '[]');
end $$;

-- A teacher of another subject in the same class sees none of its lists (0028).
reset role;
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000004',
        'authenticated', 'authenticated', 'english@test.invalid', now(), now());
insert into public.membership (tenant_id, user_id, role, display_name)
values ((select v::bigint from ids where k = 'tenant'), 'ee000000-0000-0000-0000-000000000004', 'teacher', 'Mr. English');
insert into public.group_member (group_id, user_id, role, subjects)
values ((select v::bigint from ids where k = 'group'), 'ee000000-0000-0000-0000-000000000004', 'teacher', '{English}');
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000004","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
declare
    g bigint := (select v::bigint from ids where k = 'group');
begin
    assert public.teaches_group(g), 'should teach the class';
    assert (select count(*) from public.task where group_id = g) = 0, 'sees another subject''s lists';
    assert (select count(*) from public.task_key) = 0, 'sees another subject''s keys';
    assert (select count(*) from public.task_answer) = 0, 'sees another subject''s answers';
    begin
        perform public.edit_task((select v::bigint from ids where k = 'task'), '{"questions":[]}');
        assert false, 'edited another subject''s list';
    exception when others then
        assert sqlerrm like '%task not found%', sqlerrm;
    end;
    update public.task set due_at = now() + interval '9 days' where group_id = g;
    assert not found, 'moved another subject''s due date';
end $$;

-- The teacher of the subject still sees them, each with its subject.
reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
begin
    assert (select count(*) from public.task where group_id = (select v::bigint from ids where k = 'group')) > 0;
    assert (select bool_and(subject = 'Maths') from public.task where group_id = (select v::bigint from ids where k = 'group')),
        'a list records its teacher''s subject';

    -- two subjects in the class (0029): a Physics list is handed out as Physics
    perform public.set_my_subjects((select v::bigint from ids where k = 'group'), array[' Maths', 'Physics ', '', 'Maths']);
    assert (select subjects from public.group_member
            where group_id = (select v::bigint from ids where k = 'group') and user_id = auth.uid()) = '{Maths,Physics}';
    insert into ids values ('physics_set', public.save_set(jsonb_build_object(
        'tenant_id', (select v::bigint from ids where k = 'tenant'), 'title', 'Speed', 'subject', 'Physics',
        'questions', '[{"text":"v = s/t","parts":[{"prompt":"v?","answer_type":"number","key":{"value":"5"},"points":1}]}]'::jsonb)));
    assert (select subject from public.question_set where id = (select v::bigint from ids where k = 'physics_set')) = 'Physics';
    insert into ids values ('physics_task', public.create_task((select v::bigint from ids where k = 'physics_set'),
        (select v::bigint from ids where k = 'group'), 'in_class', null));
    assert (select subject from public.task where id = (select v::bigint from ids where k = 'physics_task')) = 'Physics',
        'a hand-out takes the list''s subject';
end $$;

-- Mr. English now teaches Physics here: he sees the Physics list, not the Maths ones.
reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000004","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
declare
    g bigint := (select v::bigint from ids where k = 'group');
begin
    perform public.set_my_subjects(g, array['Physics']);
    assert (select array_agg(subject) from public.task where group_id = g) = '{Physics}',
        (select array_agg(subject)::text from public.task where group_id = g);
end $$;

-- A student's own archive (0030): only after the due date, only their own.
reset role;
update public.task set starts_at = now() - interval '2 days', due_at = now() + interval '1 day'
where id = (select v::bigint from ids where k = 'task');
select set_config('request.jwt.claims',
    json_build_object('sub', (select v from ids where k = 'student'), 'role', 'authenticated')::text, true) \g /dev/null
set local role authenticated;
do $$
begin
    perform public.set_my_task_archived((select v::bigint from ids where k = 'task'), true);
    assert false, 'archived before the due date';
exception when others then
    assert sqlerrm like '%due date has passed%', sqlerrm;
end $$;

reset role;
update public.task set due_at = now() - interval '1 hour' where id = (select v::bigint from ids where k = 'task');
set local role authenticated;
do $$
declare
    t bigint := (select v::bigint from ids where k = 'task');
begin
    perform public.set_my_task_archived(t, true);
    assert (select archived from public.task_student_state where task_id = t), 'not archived';
    perform public.set_my_task_archived(t, false);
    assert not (select archived from public.task_student_state where task_id = t), 'not restored';
    assert (select count(*) from public.task_student_state) = 1;
end $$;

-- the teacher neither archives for a student nor reads their archive
reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
begin
    begin
        perform public.set_my_task_archived((select v::bigint from ids where k = 'task'), true);
        assert false, 'a teacher archived as a student';
    exception when others then
        assert sqlerrm like '%task not found%', sqlerrm;
    end;
    assert (select count(*) from public.task_student_state) = 0, 'teacher reads a student''s archive';
end $$;

-- Another teacher (other school) sees none of it.
reset role;
select set_config('request.jwt.claims',
    '{"sub":"ee000000-0000-0000-0000-000000000003","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
begin
    assert (select count(*) from public.task where id = (select v::bigint from ids where k = 'task')) = 0;
    assert (select count(*) from public.task_answer) = 0, 'other teacher sees answers';
    assert (select count(*) from public.question_set where id = (select v::bigint from ids where k = 'template')) = 1,
           'templates are for every teacher';
    begin
        perform public.add_student((select v::bigint from ids where k = 'group'), 'Eve');
        assert false, 'added a student to another school''s group';
    exception when others then
        assert sqlerrm like '%not your group%', sqlerrm;
    end;
    begin
        perform public.remove_task_question((select v::bigint from ids where k = 'task'), 1);
        assert false, 'edited another school''s list';
    exception when others then
        assert sqlerrm like '%task not found%', sqlerrm;
    end;
    begin
        perform public.add_group_member((select v::bigint from ids where k = 'group'), auth.uid());
        assert false, 'joined another school''s group';
    exception when others then
        assert sqlerrm like '%not your group%', sqlerrm;
    end;
    assert (select count(*) from public.group_people((select v::bigint from ids where k = 'group'))) = 0,
           'other teacher reads the roster';
    begin
        perform public.new_school_year((select v::bigint from ids where k = 'next'), 'x', null, '{}', '{}', true);
        assert false, 'moved another school''s group on';
    exception when others then
        assert sqlerrm like '%not your group%', sqlerrm;
    end;
    begin
        perform public.set_my_subjects((select v::bigint from ids where k = 'group'), array['Maths']);
        assert false, 'took a subject in another school''s group';
    exception when others then
        assert sqlerrm like '%not your group%', sqlerrm;
    end;
    begin
        perform public.archive_group((select v::bigint from ids where k = 'next'), false);
        assert false, 'archived another school''s group';
    exception when others then
        assert sqlerrm like '%not your group%', sqlerrm;
    end;
end $$;

\echo classroom_test: OK
rollback;
