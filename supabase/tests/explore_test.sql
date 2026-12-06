-- Tests public sets: Explore and practice (migration 0031). Writes nothing: it
-- ends in rollback.
--
--   npm run test:db
--
-- Brings its own author, learner and sets, so it runs on any dataset.
begin;

insert into public.tenant (kind, name, slug) values ('public', 'Explore test network', 'explore-test');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
    ('00000000-0000-0000-0000-000000000000', 'ef000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'author@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ef000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'learner@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ef000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'tagger@test.invalid', now(), now());
insert into public.membership (tenant_id, user_id, role, display_name) values
    ((select id from public.tenant where slug = 'explore-test'), 'ef000000-0000-0000-0000-000000000001', 'author', 'Zyx Author'),
    ((select id from public.tenant where slug = 'explore-test'), 'ef000000-0000-0000-0000-000000000003', 'author', 'Tag Author');

-- The author saves two sets with a made-up word in them: one public, one private.
select set_config('request.jwt.claims', '{"sub":"ef000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
create temp table made (k text primary key, v bigint);
insert into made values ('public', public.save_set(jsonb_build_object(
    'tenant_id', (select id from public.tenant where slug = 'explore-test'),
    'title', 'Qwzx public set', 'subject', 'Tech', 'tags', jsonb_build_array('qwzx-tag'),
    'questions', jsonb_build_array(
        jsonb_build_object('text', 'Pick the right one', 'parts', jsonb_build_array(jsonb_build_object(
            'prompt', '', 'answer_type', 'choice', 'points', 1, 'solution', 'B is right.',
            'choices', '[{"id":"c1","text":"A"},{"id":"c2","text":"B"},{"id":"c3","text":"C"}]'::jsonb,
            'key', '{"correct":["c2"],"traps":[{"choice":"c1","note":"A looks right."}]}'::jsonb))),
        jsonb_build_object('text', 'Type the word', 'parts', jsonb_build_array(jsonb_build_object(
            'prompt', '', 'answer_type', 'text', 'points', 2, 'solution', '',
            'choices', '[]'::jsonb,
            'key', '{"accepted":["object"],"traps":[{"value":"null","note":""}]}'::jsonb))),
        jsonb_build_object('text', 'No answer yet', 'parts', jsonb_build_array(jsonb_build_object(
            'prompt', '', 'answer_type', 'number', 'points', 1, 'solution', '',
            'choices', '[]'::jsonb, 'key', '{"value":""}'::jsonb)))
    )
)));
insert into made values ('private', public.save_set(jsonb_build_object(
    'tenant_id', (select id from public.tenant where slug = 'explore-test'),
    'title', 'Qwzx private set',
    'questions', jsonb_build_array(jsonb_build_object('text', 'Secret', 'parts', jsonb_build_array(jsonb_build_object(
        'prompt', '', 'answer_type', 'number', 'points', 1, 'solution', '', 'choices', '[]'::jsonb,
        'key', '{"value":"7"}'::jsonb))))
)));
-- A second author with many tags (the tag chips must not be all theirs).
select set_config('request.jwt.claims', '{"sub":"ef000000-0000-0000-0000-000000000003","role":"authenticated"}', true) \g /dev/null
insert into made values ('tagger', public.save_set(jsonb_build_object(
    'tenant_id', (select id from public.tenant where slug = 'explore-test'),
    'title', 'Many tags', 'tags', jsonb_build_array('aaq1', 'aaq2', 'aaq3', 'aaq4', 'aaq5', 'aaq6'),
    'questions', jsonb_build_array(jsonb_build_object('text', 'Seven', 'parts', jsonb_build_array(jsonb_build_object(
        'prompt', '', 'answer_type', 'number', 'points', 1, 'solution', '', 'choices', '[]'::jsonb,
        'key', '{"value":"7"}'::jsonb))))
)));
update public.question_set set visibility = 'public', published_at = now()
where id in (select v from made where k in ('public', 'tagger'));
grant select on made to authenticated;

-- From here on: the learner, as the app calls it.
select set_config('request.jwt.claims', '{"sub":"ef000000-0000-0000-0000-000000000002","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
declare
    pub bigint := (select v from made where k = 'public');
    priv bigint := (select v from made where k = 'private');
    r jsonb;
    s jsonb;
    fb jsonb;
begin
    -- tag chips go round the authors: the other author's only tag comes
    -- before this one's third (alphabetically it would come after all six)
    r := public.explore_tags(50);
    assert (select o from jsonb_array_elements(r) with ordinality e(t, o) where t ->> 'tag' = 'qwzx-tag')
         < (select o from jsonb_array_elements(r) with ordinality e(t, o) where t ->> 'tag' = 'aaq3'),
           'a spread across authors: ' || r;

    -- search: every word must match; private sets never show
    r := public.explore_sets('qwzx');
    assert jsonb_array_length(r) = 1, 'only the public set: ' || r;
    assert r -> 0 ->> 'title' = 'Qwzx public set';
    assert r -> 0 ->> 'author' = 'Zyx Author';
    assert (r -> 0 ->> 'questions')::int = 3;
    assert jsonb_array_length(public.explore_sets('QWZX type')) = 1, 'a word from a question, any case';
    assert jsonb_array_length(public.explore_sets('qwzx-tag')) = 1, 'a tag';
    assert jsonb_array_length(public.explore_sets('qwzx nothinglikethis')) = 0, 'all words must match';
    assert jsonb_array_length(public.explore_sets('qwz_')) = 0, '_ is a character, not a wildcard';
    assert public.explore_tags(50) @> '[{"tag":"qwzx-tag"}]', 'the tag is suggested';

    -- the set to practise: no keys, questions without a key left out
    s := public.practice_set(pub);
    assert jsonb_array_length(s -> 'questions') = 2, 'the unanswered question is left out: ' || s;
    assert (s ->> 'total_points')::int = 3;
    assert s::text !~ '"(correct|accepted|traps|key)"', 'no key reaches the learner: ' || s;
    assert s #>> '{questions,1,no}' = '2';
    assert public.practice_set(priv) is null, 'a private set is not there';

    -- keys stay unreadable directly
    assert not exists (select 1 from public.question_part p join public.question_set_item i on i.question_id = p.question_id
                       where i.set_id = pub), 'question_part is not readable';

    -- check: the trap, a right answer, a text trap without a note, a blank
    fb := public.check_practice(pub, jsonb_build_array(
        jsonb_build_object('part_id', (s #>> '{questions,0,parts,0,id}')::bigint, 'response', '{"choices":["c1"]}'::jsonb),
        jsonb_build_object('part_id', (s #>> '{questions,1,parts,0,id}')::bigint, 'response', '{"value":"  NULL "}'::jsonb)));
    assert jsonb_array_length(fb) = 2, fb::text;
    assert fb -> 0 ->> 'trap' = 'A looks right.', 'the trap note: ' || fb;
    assert not (fb -> 0 ->> 'correct')::boolean;
    assert fb -> 0 -> 'key' = '["c2"]', 'the answer after checking';
    assert fb -> 1 ->> 'trap' = '', 'a trap without a note is still a trap: ' || fb;

    fb := public.check_practice(pub, jsonb_build_array(
        jsonb_build_object('part_id', (s #>> '{questions,0,parts,0,id}')::bigint, 'response', '{"choices":["c2"]}'::jsonb),
        jsonb_build_object('part_id', (s #>> '{questions,1,parts,0,id}')::bigint, 'response', '{"value":"   "}'::jsonb)));
    assert jsonb_array_length(fb) = 1, 'blank is skipped, and a second try is fine: ' || fb;
    assert (fb -> 0 ->> 'correct')::boolean and fb -> 0 -> 'trap' = 'null', fb::text;
    assert (fb -> 0 ->> 'earned')::int = 1;

    -- another set's part, or a private set, is refused
    begin
        perform public.check_practice(priv, '[]'::jsonb);
        assert false, 'a private set cannot be practised';
    exception when raise_exception then null;
    end;

    -- the learner's own rows, and the card counts them
    assert (select count(*) from public.practice_answer) = 3, 'three answers kept (blank skipped)';
    assert (select count(*) from public.practice_answer where trap) = 2;
    r := public.explore_sets('qwzx');
    assert (r -> 0 ->> 'learners')::int = 1 and (r -> 0 ->> 'mine')::int = 2, r::text;
end $$;

select 'explore_test: ok' as result;
rollback;
