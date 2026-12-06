-- Tests reveal cards and reactions (migration 0032). Writes nothing: it ends
-- in rollback.
--
--   npm run test:db
--
-- Brings its own author, two learners and a set, so it runs on any dataset.
begin;

insert into public.tenant (kind, name, slug) values ('public', 'Reveal test network', 'reveal-test');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'jokes@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'reader1@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'reader2@test.invalid', now(), now());
insert into public.membership (tenant_id, user_id, role, display_name) values
    ((select id from public.tenant where slug = 'reveal-test'), 'ee000000-0000-0000-0000-000000000001', 'author', 'Joke Author');

-- Two jokes (one with nothing to reveal) and one real question.
select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
create temp table made (k text primary key, v bigint);
insert into made values ('set', public.save_set(jsonb_build_object(
    'tenant_id', (select id from public.tenant where slug = 'reveal-test'),
    'title', 'Reveal test set',
    'questions', jsonb_build_array(
        jsonb_build_object('text', 'Why did the test pass?', 'parts', jsonb_build_array(jsonb_build_object(
            'prompt', '', 'answer_type', 'reveal', 'points', 0, 'solution', 'It was well grounded.',
            'choices', '[]'::jsonb, 'key', '{}'::jsonb))),
        jsonb_build_object('text', 'A joke without a punchline', 'parts', jsonb_build_array(jsonb_build_object(
            'prompt', '', 'answer_type', 'reveal', 'points', 0, 'solution', '  ',
            'choices', '[]'::jsonb, 'key', '{}'::jsonb))),
        jsonb_build_object('text', 'Two plus two', 'parts', jsonb_build_array(jsonb_build_object(
            'prompt', '', 'answer_type', 'number', 'points', 2, 'solution', '',
            'choices', '[]'::jsonb, 'key', '{"value":"4"}'::jsonb)))
    )
)));
update public.question_set set visibility = 'public', published_at = now() where id = (select v from made where k = 'set');
grant select on made to authenticated;

select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000002","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
declare
    sid bigint := (select v from made where k = 'set');
    s jsonb;
    pid bigint;
    fb jsonb;
    r jsonb;
begin
    -- the player gets the joke without its punchline, worth no points
    s := public.practice_set(sid);
    assert jsonb_array_length(s -> 'questions') = 2, 'the joke without a punchline is left out: ' || s;
    assert s #>> '{questions,0,parts,0,type}' = 'reveal', s::text;
    assert (s #>> '{questions,0,parts,0,points}')::int = 0;
    assert (s ->> 'total_points')::int = 2, 'only the real question counts: ' || s;
    assert position('grounded' in s::text) = 0, 'the punchline stays on the server';
    pid := (s #>> '{questions,0,parts,0,id}')::bigint;

    -- revealing: any response; the punchline and the (empty) reactions come back
    fb := public.check_practice(sid, jsonb_build_array(jsonb_build_object('part_id', pid, 'response', '{}'::jsonb)));
    assert jsonb_array_length(fb) = 1, fb::text;
    assert fb -> 0 ->> 'solution' = 'It was well grounded.', fb::text;
    assert (fb -> 0 ->> 'correct')::boolean and (fb -> 0 ->> 'earned')::int = 0, fb::text;
    assert fb -> 0 -> 'reactions' = '{"groan":0,"lol":0,"heard":0,"mine":null}', fb::text;
    assert (select count(*) from public.practice_answer) = 1, 'a reveal is kept, so the set counts the reader';

    -- reacting: set, change, clear
    r := public.react_part(sid, pid, 'lol');
    assert r = '{"groan":0,"lol":1,"heard":0,"mine":"lol"}', r::text;
    r := public.react_part(sid, pid, 'groan');
    assert r = '{"groan":1,"lol":0,"heard":0,"mine":"groan"}', 'one reaction each: ' || r;
    begin
        perform public.react_part(sid, pid, 'meh');
        assert false, 'unknown reactions are refused';
    exception when raise_exception then null;
    end;
    begin
        perform public.react_part(sid, (s #>> '{questions,1,parts,0,id}')::bigint + 1000000, 'lol');
        assert false, 'a part of another set is refused';
    exception when raise_exception then null;
    end;
end $$;

-- A second reader sees the first one's groan, not as their own.
reset role;
select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000003","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
declare
    sid bigint := (select v from made where k = 'set');
    pid bigint := (public.practice_set(sid) #>> '{questions,0,parts,0,id}')::bigint;
    r jsonb;
begin
    r := public.react_part(sid, pid, 'heard');
    assert r = '{"groan":1,"lol":0,"heard":1,"mine":"heard"}', r::text;
    r := public.react_part(sid, pid, null);
    assert r = '{"groan":1,"lol":0,"heard":0,"mine":null}', 'cleared: ' || r;
    assert (select count(*) from public.part_reaction) = 0, 'only one''s own reactions are readable';
end $$;

select 'reveal_test: ok' as result;
rollback;
