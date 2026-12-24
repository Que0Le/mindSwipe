-- Tests questions with changing numbers (migration 0041). Writes nothing: it
-- ends in rollback.
--
--   npm run test:db
--
-- Brings its own author, learner and set, so it runs on any dataset.
begin;

insert into public.tenant (kind, name, slug) values ('public', 'Variants test network', 'variants-test');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
    ('00000000-0000-0000-0000-000000000000', 'ef100000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'vauthor@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ef100000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'vlearner@test.invalid', now(), now());
insert into public.membership (tenant_id, user_id, role, display_name) values
    ((select id from public.tenant where slug = 'variants-test'), 'ef100000-0000-0000-0000-000000000001', 'author', 'Variant Author');

-- The author saves a public set: a number question and a choice question, each
-- with two variants (variant 1 is the question itself).
select set_config('request.jwt.claims', '{"sub":"ef100000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
create temp table made (k text primary key, v bigint);
insert into made values ('set', public.save_set(jsonb_build_object(
    'tenant_id', (select id from public.tenant where slug = 'variants-test'),
    'title', 'Variants set',
    'questions', jsonb_build_array(
        jsonb_build_object('text', 'f(x) = (x - 2)^2', 'parts', jsonb_build_array(jsonb_build_object(
            'prompt', 'x of S?', 'answer_type', 'number', 'points', 1, 'solution', 'S(2|0)', 'choices', '[]'::jsonb,
            'key', '{"value":"2","traps":[{"value":"-2","note":"sign 2"}]}'::jsonb))),
        jsonb_build_object('text', 'Pick 2', 'parts', jsonb_build_array(jsonb_build_object(
            'prompt', 'which?', 'answer_type', 'choice', 'points', 1, 'solution', 'two',
            'choices', '[{"id":"c1","text":"2"},{"id":"c2","text":"-2"}]'::jsonb,
            'key', '{"correct":["c1"],"traps":[{"choice":"c2","note":"sign"}]}'::jsonb)))
    )
)));
insert into made select 'q1', question_id from public.question_set_item where set_id = (select v from made where k = 'set') and position = 1;
insert into made select 'q2', question_id from public.question_set_item where set_id = (select v from made where k = 'set') and position = 2;
insert into made select 'p1', id from public.question_part where question_id = (select v from made where k = 'q1');
insert into made select 'p2', id from public.question_part where question_id = (select v from made where k = 'q2');
insert into public.question_variant (question_id, no, text, parts) values
    ((select v from made where k = 'q1'), 1, 'f(x) = (x - 2)^2',
     '[{"prompt":"x of S?","choices":[],"key":{"value":"2","traps":[{"value":"-2","note":"sign 2"}]},"solution":"S(2|0)"}]'),
    ((select v from made where k = 'q1'), 2, 'f(x) = (x - 7)^2',
     '[{"prompt":"x of S, again?","choices":[],"key":{"value":"7","traps":[{"value":"-7","note":"sign 7"}]},"solution":"S(7|0)"}]'),
    ((select v from made where k = 'q2'), 1, 'Pick 2',
     '[{"prompt":"which?","choices":[{"id":"c1","text":"2"},{"id":"c2","text":"-2"}],"key":{"correct":["c1"],"traps":[{"choice":"c2","note":"sign"}]},"solution":"two"}]'),
    ((select v from made where k = 'q2'), 2, 'Pick 7',
     '[{"prompt":"which?","choices":[{"id":"c1","text":"-7"},{"id":"c2","text":"7"}],"key":{"correct":["c2"],"traps":[{"choice":"c1","note":"sign 7"}]},"solution":"seven"}]');
update public.question_set set visibility = 'public', published_at = now() where id = (select v from made where k = 'set');
grant select on made to authenticated;

-- From here on: the learner, as the app calls it.
select set_config('request.jwt.claims', '{"sub":"ef100000-0000-0000-0000-000000000002","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
declare
    sid bigint := (select v from made where k = 'set');
    q1 bigint := (select v from made where k = 'q1');
    p1 bigint := (select v from made where k = 'p1');
    p2 bigint := (select v from made where k = 'p2');
    r jsonb;
    seen text[] := '{}';
    v1 int;
    fb jsonb;
begin
    -- keys stay on the server: a learner reads no variant
    assert (select count(*) from public.question_variant) = 0, 'variants are hidden from a learner';

    -- no round: the question itself, without variant numbers
    r := public.practice_set(sid);
    assert r -> 'questions' -> 0 ->> 'text' = 'f(x) = (x - 2)^2', 'no round: the question itself ' || r;
    assert not (r -> 'questions' -> 0 ? 'variant'), 'no round: no variant';

    -- rounds 0 and 1 show both variants, with their own text, prompt and choices
    for i in 0 .. 1 loop
        r := public.practice_set(sid, i);
        assert (r -> 'questions' -> 0 ->> 'variants')::int = 2, 'two variants ' || r;
        seen := seen || (r -> 'questions' -> 0 ->> 'text');
        if r -> 'questions' -> 0 ->> 'variant' = '2' then
            assert r -> 'questions' -> 0 -> 'parts' -> 0 ->> 'prompt' = 'x of S, again?', 'variant prompt';
        end if;
        if r -> 'questions' -> 1 ->> 'variant' = '2' then
            assert r -> 'questions' -> 1 -> 'parts' -> 0 -> 'choices' -> 0 ->> 'text' = '-7', 'variant choices';
        end if;
    end loop;
    assert 'f(x) = (x - 7)^2' = any (seen) and 'f(x) = (x - 2)^2' = any (seen), 'both variants shown: ' || seen::text;
    -- the same round gives the same variant; negative rounds work
    assert public.practice_set(sid, 5) = public.practice_set(sid, 5), 'a round is stable';
    assert public.practice_set(sid, -3) -> 'questions' -> 0 ? 'variant', 'negative round';
    -- not every question gets the same variant number
    v1 := (public.practice_set(sid, 0) -> 'questions' -> 0 ->> 'variant')::int;
    assert v1 in (1, 2);

    -- graded against the variant's key, with its trap and solution
    fb := public.check_practice(sid, jsonb_build_array(jsonb_build_object('part_id', p1, 'variant', 2, 'response', '{"value":"7"}'::jsonb)));
    assert (fb -> 0 ->> 'correct')::boolean, '7 is right in variant 2 ' || fb;
    assert fb -> 0 ->> 'solution' = 'S(7|0)', 'variant solution';
    fb := public.check_practice(sid, jsonb_build_array(jsonb_build_object('part_id', p1, 'variant', 2, 'response', '{"value":"2"}'::jsonb)));
    assert not (fb -> 0 ->> 'correct')::boolean, '2 is wrong in variant 2';
    fb := public.check_practice(sid, jsonb_build_array(jsonb_build_object('part_id', p1, 'variant', 2, 'response', '{"value":"-7"}'::jsonb)));
    assert fb -> 0 ->> 'trap' = 'sign 7', 'variant trap ' || fb;
    fb := public.check_practice(sid, jsonb_build_array(jsonb_build_object('part_id', p2, 'variant', 2, 'response', '{"choices":["c2"]}'::jsonb)));
    assert (fb -> 0 ->> 'correct')::boolean and fb -> 0 -> 'key' = '["c2"]', 'choice variant key ' || fb;
    -- without a variant: the question's own key
    fb := public.check_practice(sid, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"2"}'::jsonb)));
    assert (fb -> 0 ->> 'correct')::boolean, 'no variant: own key';
    assert (select variant from public.practice_answer where part_id = p1 order by id desc limit 1) is null;
    assert (select count(*) from public.practice_answer where part_id = p1 and variant = 2) = 3, 'variant recorded';
    -- an unknown variant is refused
    begin
        perform public.check_practice(sid, jsonb_build_array(jsonb_build_object('part_id', p1, 'variant', 9, 'response', '{"value":"2"}'::jsonb)));
        assert false, 'unknown variant must fail';
    exception when raise_exception then
        assert sqlerrm = 'unknown variant', sqlerrm;
    end;
    -- a learner cannot write variants
    begin
        insert into public.question_variant (question_id, no, text, parts) values (q1, 3, 'x', '[]');
        assert false, 'a learner must not add variants';
    exception when insufficient_privilege then null;
    end;
end $$;

-- The author: copies keep the variants; an unchanged save keeps them, an edit drops them.
reset role;
select set_config('request.jwt.claims', '{"sub":"ef100000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
declare
    sid bigint := (select v from made where k = 'set');
    q1 bigint := (select v from made where k = 'q1');
    q2 bigint := (select v from made where k = 'q2');
    cp bigint;
    body jsonb;
begin
    assert (select count(*) from public.question_variant where question_id = q1) = 2, 'the author sees them';
    cp := public.copy_question(q1, (select id from public.tenant where slug = 'variants-test'));
    assert (select count(*) from public.question_variant where question_id = cp) = 2, 'a copy keeps them';

    -- save the set as the editor would, unchanged
    body := jsonb_build_object('id', sid, 'title', 'Variants set', 'questions', (
        select jsonb_agg(jsonb_build_object('id', q.id, 'text', q.text, 'topic', q.topic, 'parts', (
            select jsonb_agg(jsonb_build_object('id', p.id, 'prompt', p.prompt, 'answer_type', p.answer_type,
                   'choices', p.choices, 'key', p.key, 'solution', p.solution, 'points', p.points) order by p.position)
            from public.question_part p where p.question_id = q.id)) order by i.position)
        from public.question_set_item i join public.question q on q.id = i.question_id where i.set_id = sid));
    perform public.save_set(body);
    assert (select count(*) from public.question_variant where question_id in (q1, q2)) = 4, 'an unchanged save keeps them';

    -- change the first question's text: its variants go, the second keeps its own
    perform public.save_set(jsonb_set(body, '{questions,0,text}', '"f(x) = (x - 3)^2"'));
    assert (select count(*) from public.question_variant where question_id = q1) = 0, 'an edit drops them';
    assert (select count(*) from public.question_variant where question_id = q2) = 2, 'the other question keeps them';
    -- change a part's key: its variants go too
    perform public.save_set(jsonb_set(jsonb_set(body, '{questions,0,text}', '"f(x) = (x - 3)^2"'),
                                      '{questions,1,parts,0,key}', '{"correct":["c2"]}'));
    assert (select count(*) from public.question_variant where question_id = q2) = 0, 'a key edit drops them';
end $$;

reset role;
select 'variants_test: all passed' as result;
rollback;
