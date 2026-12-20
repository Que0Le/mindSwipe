-- Tests Join group (migrations 0039, 0040). Writes nothing: it ends in rollback.
--
--   npm run test:db
--
-- Brings its own school, teachers, students and list.
begin;

insert into public.tenant (kind, name, slug) values ('school', 'Live test school', 'live-test');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('ef390000-0000-0000-0000-00000000000' || n)::uuid, 'authenticated', 'authenticated',
       'live' || n || '@test.invalid', now(), now()
from generate_series(1, 9) n;
insert into public.membership (tenant_id, user_id, role, display_name)
select t.id, ('ef390000-0000-0000-0000-00000000000' || x.n)::uuid, x.r::public.app_role, x.nm
from public.tenant t, (values (1, 'teacher', 'T One'), (2, 'teacher', 'T Two'), (3, 'student', 'Secret Realname'), (5, 'author', 'Writer')) x(n, r, nm)
where t.slug = 'live-test';

create function pg_temp.act(n int) returns void language sql as $$
    select set_config('request.jwt.claims', json_build_object('sub', 'ef390000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
-- the message an action is refused with, or 'allowed'
create function pg_temp.refused(q text) returns text language plpgsql as $$
begin
    execute q;
    return 'allowed';
exception when others then
    return sqlerrm;
end;
$$;

do $$ begin perform pg_temp.act(1); end $$;
create temp table made (k text primary key, v bigint);
insert into made values ('set', public.save_set(jsonb_build_object(
    'tenant_id', (select id from public.tenant where slug = 'live-test'), 'title', 'Private list',
    'questions', jsonb_build_array(
        jsonb_build_object('text', 'Two parts', 'parts', jsonb_build_array(
            jsonb_build_object('prompt', 'x', 'answer_type', 'number', 'points', 1, 'solution', 'Because.', 'choices', '[]'::jsonb, 'key', '{"value":"7","traps":[{"value":"5","note":"Check the sign."}]}'::jsonb),
            jsonb_build_object('prompt', 'y', 'answer_type', 'choice', 'points', 2, 'solution', '',
                'choices', '[{"id":"c1","text":"A"},{"id":"c2","text":"B"}]'::jsonb, 'key', '{"correct":["c2"]}'::jsonb))),
        jsonb_build_object('text', 'Not ready', 'parts', jsonb_build_array(
            jsonb_build_object('prompt', '', 'answer_type', 'number', 'points', 1, 'solution', '', 'choices', '[]'::jsonb, 'key', '{"value":""}'::jsonb))),
        jsonb_build_object('text', 'Last', 'parts', jsonb_build_array(
            jsonb_build_object('prompt', '', 'answer_type', 'text', 'points', 1, 'solution', '', 'choices', '[]'::jsonb, 'key', '{"accepted":["ja"]}'::jsonb)))
    ))));
grant select, insert on made to authenticated;
set local role authenticated;

do $$
declare
    sid bigint := (select m.v from made m where k = 'set');
    g bigint; g2 bigint; code text; v jsonb; t bigint; t2 bigint; s jsonb; fb jsonb; p1 bigint; p2 bigint; mia bigint; ben bigint;
begin
    -- only teachers open groups
    perform pg_temp.act(3);
    assert pg_temp.refused('select public.live_new()') like 'Only teachers%', 'a student opens no group';
    perform pg_temp.act(4);
    assert pg_temp.refused('select public.live_new()') like 'Only teachers%', 'a visitor opens no group';
    perform pg_temp.act(5);
    assert pg_temp.refused('select public.live_new()') like 'Only teachers%', 'an author is no teacher';
    perform pg_temp.act(1);
    g := public.live_new();
    v := public.live_view(g);
    code := v ->> 'code';
    assert code ~ '^[ACDEFGHJKMNPQRTUVWXY2-9]{6}$', 'a code: ' || code;
    assert v -> 'task_id' = 'null' and v -> 'students' = '[]', 'empty at first';

    -- joining: any case and spacing of the code, -1 for a taken name
    perform pg_temp.act(3);
    assert public.live_join(lower(left(code, 3)) || ' ' || right(code, 3), '  Michael   D. ') = 'Michael D.';
    assert public.live_join(code, 'Someone Else') = 'Michael D.', 'the same device keeps its name';
    assert public.live_me(code) ->> 'state' = 'waiting';
    perform pg_temp.act(4);
    assert public.live_me(code) is null, 'not joined yet';
    assert pg_temp.refused(format('select public.live_join(%L, %L)', 'zzzzz', 'Ben')) like 'No live practice%';
    assert pg_temp.refused(format('select public.live_join(%L, %L)', code, '7!')) like 'Type a name%';
    assert pg_temp.refused(format('select public.live_join(%L, %L)', code, repeat('x', 31))) like 'Type a name%';
    assert pg_temp.refused(format('select public.live_join(%L, %L)', code, U&'\200b\200b \200b')) like 'Type a name%', 'invisible';
    assert public.live_join(code, 'michael d.') = 'michael d.-1', 'case does not matter';
    perform pg_temp.act(5);
    assert public.live_join(code, 'Michael D.') = 'Michael D.-2';

    -- nobody reads the tables or the inner functions, and the list is still closed
    assert pg_temp.refused('select * from public.live_student') like 'permission denied%';
    assert pg_temp.refused('select public.live_random_code()') like 'permission denied%';
    assert pg_temp.refused('select public.live_copy(1, 1)') like 'permission denied%';
    assert pg_temp.refused('select public.live_cleanup()') like 'permission denied%';
    assert public.practice_set(sid) is null, 'private until started';

    -- the teacher's view: names, no accounts
    perform pg_temp.act(1);
    v := public.live_view(g);
    assert (select string_agg(x ->> 'name', ',' order by (x ->> 'id')::bigint) from jsonb_array_elements(v -> 'students') x)
         = 'Michael D.,michael d.-1,Michael D.-2', v::text;
    assert v::text not like '%ef390000%' and v::text not like '%Secret%', 'no account in the view: ' || v;
    assert (select array_agg(distinct k order by k) from jsonb_array_elements(v -> 'students') x, jsonb_object_keys(x) k)
         = array['active', 'id', 'joined_at', 'name', 'removed'], 'a signed-in student looks like the others';
    mia := (v -> 'students' -> 0 ->> 'id')::bigint;
    ben := (v -> 'students' -> 1 ->> 'id')::bigint;

    -- renaming, with the same rule for taken names
    assert public.live_rename(ben, 'Ben K.') = 'Ben K.';
    assert public.live_rename(ben, 'ben k.') = 'ben k.', 'its own name is not taken';
    assert public.live_rename(ben, 'Michael D.') = 'Michael D.-1';
    assert public.live_rename(ben, 'Ben K.') = 'Ben K.';
    perform pg_temp.act(4);
    assert public.live_me(code) ->> 'name' = 'Ben K.', 'the student sees it';

    -- another teacher and a student get nothing
    for n in 2..3 loop
        perform pg_temp.act(n);
        assert pg_temp.refused(format('select public.live_view(%s)', g)) like 'This live practice is not yours%';
        assert pg_temp.refused(format('select public.live_view_task(%s)', g)) like 'This live practice is not yours%';
        assert pg_temp.refused(format('select public.live_start(%s, %s, false)', g, sid)) like 'This live practice is not yours%';
        assert pg_temp.refused(format('select public.live_rename(%s, %L)', ben, 'Hacked')) like 'This live practice is not yours%';
        assert pg_temp.refused(format('select public.live_remove(%s, true)', ben)) like 'This live practice is not yours%';
        assert pg_temp.refused(format('select public.live_joining(%s, false)', g)) like 'This live practice is not yours%';
        assert pg_temp.refused(format('select public.live_end(%s)', g)) like 'This live practice is not yours%';
        assert public.live_mine() = '[]'::jsonb;
    end loop;
    assert pg_temp.refused('select public.live_rename(-1, ''Nobody'')') like 'This live practice is not yours%', 'an unknown student';
    perform pg_temp.act(2);
    g2 := public.live_new();
    assert pg_temp.refused(format('select public.live_start(%s, %s, false)', g2, sid)) like '%not in your library%', 'not with someone else''s private list';

    -- the list starts: in the teacher's order, unfinished questions left out, no key
    perform pg_temp.act(1);
    t := public.live_start(g, sid, false);
    v := public.live_view_task(g);
    assert v -> 'keys' -> (v -> 'set' -> 'questions' -> 0 -> 'parts' -> 0 ->> 'id') ->> 'value' = '7', 'the teacher gets the keys';
    perform pg_temp.act(3);
    assert public.live_me(code) ->> 'state' = 'running';
    s := public.live_task_open(t);
    assert jsonb_array_length(s -> 'set' -> 'questions') = 2 and s -> 'set' -> 'questions' -> 1 ->> 'text' = 'Last', s::text;
    assert s -> 'set' -> 'questions' -> 1 ->> 'no' = '2';
    assert s::text not like '%Because%' and s::text not like '%"key"%' and s::text not like '%accepted%', 'no key or solution: ' || s;
    p1 := (s -> 'set' -> 'questions' -> 0 -> 'parts' -> 0 ->> 'id')::bigint;
    p2 := (s -> 'set' -> 'questions' -> 0 -> 'parts' -> 1 ->> 'id')::bigint;

    -- the first answer counts, a repeat changes nothing
    fb := public.live_submit(t, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"5"}'::jsonb))) -> 'feedback';
    assert jsonb_array_length(fb) = 1 and not (fb -> 0 ->> 'correct')::boolean and fb -> 0 ->> 'solution' = 'Because.'
       and fb -> 0 ->> 'trap' = 'Check the sign.', fb::text;
    fb := public.live_submit(t, jsonb_build_array(
        jsonb_build_object('part_id', p1, 'response', '{"value":"7"}'::jsonb),
        jsonb_build_object('part_id', p2, 'response', '{"choices":["c2"]}'::jsonb))) -> 'feedback';
    assert jsonb_array_length(fb) = 2 and fb -> 0 -> 'response' ->> 'value' = '5' and (fb -> 1 ->> 'earned')::int = 2, fb::text;
    assert public.live_task_open(t) -> 'feedback' = fb, 'back after a refresh';
    assert (select count(*) from public.practice_answer where set_id = sid) = 0, 'a copy: nothing in the practice history';
    assert pg_temp.refused(format('select public.live_submit(%s, ''[{"part_id":-5,"response":{"value":"1"}}]'')', t)) like 'unknown part%';

    assert public.practice_set(sid) is null, 'the original stays closed';
    assert pg_temp.refused(format('select public.check_practice(%s, ''[]'')', sid)) like 'set not found%', 'and grades nothing';

    -- strangers: not the list, not the answers
    perform pg_temp.act(6);
    assert pg_temp.refused(format('select public.live_task_open(%s)', t)) like 'This live practice has ended%';
    assert pg_temp.refused(format('select public.live_submit(%s, ''[]'')', t)) like 'This live practice has ended%';
    assert public.practice_set(sid) is null;

    -- the teacher sees the answers by student of this group
    perform pg_temp.act(1);
    v := public.live_view(g);
    assert jsonb_array_length(v -> 'answers') = 2 and (v -> 'answers' -> 0 ->> 'student_id')::bigint = mia, v::text;
    assert v::text not like '%ef390000%';

    -- removed: out, answers gone, no way back in by the code, until let back in
    perform public.live_remove(mia, true);
    assert public.live_view(g) -> 'answers' = '[]';
    perform pg_temp.act(3);
    assert public.live_me(code) ->> 'state' = 'removed';
    assert pg_temp.refused(format('select public.live_join(%L, %L)', code, 'New Name')) like 'The teacher took%';
    assert pg_temp.refused(format('select public.live_task_open(%s)', t)) like 'This live practice has ended%';
    perform public.live_leave(code);
    assert pg_temp.refused(format('select public.live_join(%L, %L)', code, 'New Name')) like 'The teacher took%', 'leaving is no way round';
    assert public.practice_set(sid) is null;
    perform pg_temp.act(1);
    perform public.live_remove(mia, false);
    perform pg_temp.act(3);
    assert public.live_me(code) ->> 'state' = 'running';

    -- a shared device: the next person gets a new line
    perform public.live_leave(code);
    assert public.live_me(code) is null;
    assert public.live_join(code, 'Aylin') = 'Aylin';

    -- joining closed: new devices stay out, others go on
    perform pg_temp.act(1);
    perform public.live_joining(g, false);
    perform pg_temp.act(6);
    assert pg_temp.refused(format('select public.live_join(%L, %L)', code, 'Late')) like 'Joining is closed%';
    perform pg_temp.act(4);
    assert public.live_join(code, 'x') = 'Ben K.';

    -- a second list: a fresh start, same group
    perform pg_temp.act(1);
    t2 := public.live_start(g, sid, false);
    assert t2 <> t and public.live_view(g) -> 'answers' = '[]';
    perform pg_temp.act(4);
    assert (public.live_me(code) ->> 'task_id')::bigint = t2;

    -- the end: nothing more for students, the teacher can still look
    perform pg_temp.act(1);
    perform public.live_end(g);
    assert (public.live_view(g) ->> 'ended')::boolean;
    assert pg_temp.refused(format('select public.live_start(%s, %s, false)', g, sid)) like 'This live practice has ended%';
    assert pg_temp.refused(format('select public.live_joining(%s, true)', g)) like 'This live practice has ended%', 'no joining after the end';
    perform pg_temp.act(4);
    assert public.live_me(code) ->> 'state' = 'ended';
    assert pg_temp.refused(format('select public.live_submit(%s, ''[]'')', t2)) like 'This live practice has ended%';
    assert public.live_task_open(t2) ->> 'released' = 'true', 'reading is still possible';

    -- at most 5 at a time
    perform pg_temp.act(2);
    for n in 1..4 loop perform public.live_new(); end loop;
    assert pg_temp.refused('select public.live_new()') like 'You have 5%';
    insert into made values ('g', g);
end;
$$;

-- check together, and the class's answers
do $$
declare
    sid bigint := (select m.v from made m where k = 'set');
    g bigint; code text; t bigint; s jsonb; p1 bigint; p2 bigint; p3 bigint; st jsonb; one bigint; other bigint;
begin
    perform pg_temp.act(1);
    g := public.live_new();
    code := public.live_view(g) ->> 'code';
    for n in 3..9 loop
        perform pg_temp.act(n);
        perform public.live_join(code, 'Kid ' || chr(60 + n + 5));
    end loop;
    perform pg_temp.act(1);
    t := public.live_start(g, sid, true);
    -- the group has its own copy: changing the original changes nothing here
    update public.question set text = 'Edited' where owner_id = auth.uid();

    perform pg_temp.act(3);
    s := public.live_task_open(t);
    assert s #>> '{set,questions,0,text}' = 'Two parts', s::text;
    p1 := (s #>> '{set,questions,0,parts,0,id}')::bigint;
    p2 := (s #>> '{set,questions,0,parts,1,id}')::bigint;
    p3 := (s #>> '{set,questions,1,parts,0,id}')::bigint;

    -- before the check: what was sent, and nothing about right or wrong
    s := public.live_submit(t, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"5"}'::jsonb)));
    assert s = jsonb_build_object('released', false, 'feedback', '[]'::jsonb,
        'submitted', jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"5"}'::jsonb))), s::text;
    assert public.live_task_open(t)::text !~ 'Because|correct|"key"|solution|trap', 'nothing leaks on opening';
    assert not (public.live_me(code) ->> 'released')::boolean;
    assert (select count(*) from public.practice_answer where set_id = sid) = 0;
    -- changed: the last answer counts
    perform public.live_submit(t, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"7,0"}'::jsonb)));

    -- the others: two the same wrong way written differently, one alone, one hidden pair
    perform pg_temp.act(4);
    perform public.live_submit(t, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"0,5"}'::jsonb),
        jsonb_build_object('part_id', p2, 'response', '{"choices":["c1"]}'::jsonb), jsonb_build_object('part_id', p3, 'response', '{"value":"nein"}'::jsonb)));
    perform pg_temp.act(5);
    perform public.live_submit(t, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"1/2"}'::jsonb)));
    perform pg_temp.act(6);
    perform public.live_submit(t, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"99"}'::jsonb)));
    perform pg_temp.act(7);
    perform public.live_submit(t, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"666"}'::jsonb)));
    perform pg_temp.act(1);
    s := public.live_view(g);
    select (x ->> 'id')::bigint into other from jsonb_array_elements(s -> 'students') x offset 4 limit 1;
    perform public.live_hide(p1, other, true);
    perform public.live_show(t, true);
    assert (public.live_view(g) ->> 'shown')::boolean and not (public.live_view(g) ->> 'released')::boolean;
    perform pg_temp.act(8);
    s := public.live_submit(t, jsonb_build_array(jsonb_build_object('part_id', p1, 'response', '{"value":"666"}'::jsonb)));
    assert public.live_stats(t) = '[]', 'no class answers before the check';

    -- only the owner checks, shows and hides
    for n in 2..3 loop
        perform pg_temp.act(n);
        assert pg_temp.refused(format('select public.live_check(%s)', t)) like 'This live practice is not yours%';
        assert pg_temp.refused(format('select public.live_show(%s, true)', t)) like 'This live practice is not yours%';
        assert pg_temp.refused(format('select public.live_hide(%s, %s, false)', p1, other)) like 'This live practice is not yours%';
    end loop;
    assert pg_temp.refused('select public.live_hide(-1, -1, true)') like 'This live practice is not yours%';

    -- the check: locked, results and solutions out, blanks marked
    perform pg_temp.act(1);
    perform public.live_check(t);
    perform pg_temp.act(3);
    assert (public.live_me(code) ->> 'released')::boolean;
    assert pg_temp.refused(format('select public.live_submit(%s, ''[]'')', t)) like 'Your teacher has checked%';
    s := public.live_task_open(t) -> 'feedback';
    assert jsonb_array_length(s) = 3 and (s -> 0 ->> 'correct')::boolean and s -> 0 ->> 'solution' = 'Because.'
       and not (s -> 0 ->> 'blank')::boolean and (s -> 1 ->> 'blank')::boolean and s -> 1 ->> 'earned' = '0', s::text;

    -- the class's answers: equal ones together; given once or hidden: only counted
    st := public.live_stats(t);
    assert st -> 0 ->> 'answered' = '6' and st -> 0 ->> 'students' = '7' and st -> 0 ->> 'right' = '1', st::text;
    assert jsonb_array_length(st -> 0 -> 'wrong') = 1 and st #>> '{0,wrong,0,count}' = '2', st::text;
    assert st::text !~ '99|666', 'neither the single nor the hidden one: ' || st;
    assert (st -> 1 ->> 'few')::boolean and not st -> 1 ? 'choices', 'fewer than 5: nothing';
    perform pg_temp.act(1);
    perform public.live_hide(p1, other, false);
    perform pg_temp.act(3);
    assert public.live_stats(t)::text ~ '666';
    perform pg_temp.act(1);
    perform public.live_show(t, false);
    perform pg_temp.act(3);
    assert public.live_stats(t) = '[]', 'switched off again';

    -- at once: only for what this student has answered; a strange part is refused
    perform pg_temp.act(1);
    t := public.live_start(g, sid, false);
    perform public.live_show(t, true);
    perform pg_temp.act(3);
    assert public.live_stats(t) = '[]';
    assert pg_temp.refused(format('select public.live_submit(%s, ''[{"part_id":%s,"response":{"value":"7"}}]'')', t, p1)) like 'unknown part%', 'a part of another list';

    -- never checked: the end releases the results
    perform pg_temp.act(1);
    t := public.live_start(g, sid, true);
    perform public.live_end(g);
    perform pg_temp.act(3);
    assert jsonb_array_length(public.live_task_open(t) -> 'feedback') = 3;
    perform pg_temp.act(2);
    assert pg_temp.refused(format('select public.live_stats(%s)', t)) like 'This live practice has ended%', 'not in the group';
end;
$$;

-- after 14 days everything about it is gone; also the copies
reset role;
update public.live_group set created_at = now() - interval '15 days' where id = (select v from made where k = 'g');
do $$
declare g bigint := (select v from made where k = 'g');
begin
    perform pg_temp.act(1);
    assert pg_temp.refused(format('select public.live_view(%s)', g)) like 'This live practice is not yours%', 'closed even before the cleanup';
    perform public.live_cleanup();
    assert not exists (select 1 from public.live_student where group_id = g);
    assert not exists (select 1 from public.live_group where id = g);
end;
$$;

rollback;
\echo live_test: ok
