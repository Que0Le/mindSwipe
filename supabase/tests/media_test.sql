-- Tests audio in questions (migration 0034). Writes nothing: it ends in
-- rollback. No file is uploaded; storage is checked through its policies.
--
--   npm run test:db
--
-- Brings its own school (teacher, student, a group) and an outsider.
begin;

insert into public.tenant (kind, name, slug) values
    ('paid', 'Media test school', 'media-test'),
    ('private', 'Media other school', 'media-other');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000031', 'authenticated', 'authenticated', 'mt-teacher@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000032', 'authenticated', 'authenticated', 'mt-student@test.invalid', now(), now()),
    ('00000000-0000-0000-0000-000000000000', 'ee000000-0000-0000-0000-000000000033', 'authenticated', 'authenticated', 'mt-outsider@test.invalid', now(), now());
insert into public.membership (tenant_id, user_id, role, display_name) values
    ((select id from public.tenant where slug = 'media-test'), 'ee000000-0000-0000-0000-000000000031', 'teacher', 'Ms. Listen'),
    ((select id from public.tenant where slug = 'media-test'), 'ee000000-0000-0000-0000-000000000032', 'student', 'Sam Student'),
    ((select id from public.tenant where slug = 'media-other'), 'ee000000-0000-0000-0000-000000000033', 'teacher', 'Mr. Outside');

create temp table ids (k text primary key, v text);
grant select, insert on ids to authenticated;

-- as the teacher: upload, save a set with the token, make a group and a task
select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000031","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
declare
    tenant bigint := (select id from public.tenant where slug = 'media-test');
    r jsonb;
    pid text;
    sid bigint;
    g bigint;
begin
    -- limits
    begin
        perform public.add_media(tenant, 'audio', 'audio/mpeg', 11 * 1024 * 1024, 1000, 'mp3');
        assert false, 'over 10 MB';
    exception when raise_exception then assert sqlerrm like '%10 MB%', sqlerrm;
    end;
    begin
        perform public.add_media(tenant, 'audio', 'audio/wav', 1000, 1000, 'wav');
        assert false, 'wav';
    exception when raise_exception then assert sqlerrm like '%.mp3 or .m4a%', sqlerrm;
    end;
    begin
        perform public.add_media(tenant, 'audio', 'audio/mpeg', 1000, 11 * 60 * 1000, 'mp3');
        assert false, 'over 10 minutes';
    exception when raise_exception then assert sqlerrm like '%10 minutes%', sqlerrm;
    end;
    begin
        perform public.add_media((select id from public.tenant where slug = 'media-other'), 'audio', 'audio/mpeg', 1000, 1000, 'mp3');
        assert false, 'not a teacher of that school';
    exception when raise_exception then null;
    end;

    r := public.add_media(tenant, 'audio', 'audio/mp4', 360000, 62000, 'M4A');
    pid := r ->> 'id';
    assert r ->> 'path' = 'ee000000-0000-0000-0000-000000000031/' || pid || '.m4a', r::text;
    insert into ids values ('media', pid), ('path', r ->> 'path');

    -- the owner can load it before it is used anywhere
    assert (select count(*) from public.media_info(array[pid, 'nosuchid00000'])) = 1;
    assert (select duration_ms from public.media_info(array[pid])) = 62000;

    -- an unknown token stops the save
    begin
        perform public.save_set(jsonb_build_object('tenant_id', tenant, 'title', 'Broken',
            'questions', jsonb_build_array(jsonb_build_object('text', 'Listen ![x](media:0000000000dead)',
                'parts', jsonb_build_array(jsonb_build_object('prompt', 'a?', 'answer_type', 'text',
                    'key', '{"accepted":["a"]}'::jsonb))))));
        assert false, 'unknown token saved';
    exception when raise_exception then assert sqlerrm like '%Unknown audio%', sqlerrm;
    end;

    -- one recording, two parts; the token in the text, a second mention in a
    -- solution: one row in question_media
    sid := public.save_set(jsonb_build_object('tenant_id', tenant, 'title', 'Listening 1',
        'questions', jsonb_build_array(jsonb_build_object(
            'text', E'Listen to the conversation.\n![Two friends](media:' || pid || ')',
            'parts', jsonb_build_array(
                jsonb_build_object('prompt', 'Where are they?', 'answer_type', 'text',
                                   'key', '{"accepted":["station"]}'::jsonb,
                                   'solution', 'At 0:12, see ![again](media:' || pid || ')'),
                jsonb_build_object('prompt', 'Why is Tom late?', 'answer_type', 'choice',
                                   'choices', '[{"id":"c1","text":"train"},{"id":"c2","text":"bus"}]'::jsonb,
                                   'key', '{"correct":["c1"]}'::jsonb))))));
    insert into ids values ('set', sid::text);

    g := public.create_group(tenant, 'Media 9a', 'class', 'Englisch');
    insert into ids values ('group', g::text);
    insert into ids values ('task', public.create_task(sid, g, 'in_class', null)::text);
end $$;

reset role;
do $$
begin
    assert (select count(*) from public.question_media qm
            join public.question_set_item i on i.question_id = qm.question_id
            where i.set_id = (select v::bigint from ids where k = 'set')) = 1, 'one row per question and file';
end $$;
-- the student joins the group
insert into public.group_member (group_id, user_id, role)
values ((select v::bigint from ids where k = 'group'), 'ee000000-0000-0000-0000-000000000032', 'student');

-- as the student: the task shows the audio, so it may be loaded
select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000032","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
declare
    pid text := (select v from ids where k = 'media');
begin
    assert (select count(*) from public.media_info(array[pid])) = 1, 'student of the group';
    assert public.can_read_media_path((select v from ids where k = 'path')), 'storage read for the student';
    -- a student cannot upload
    begin
        perform public.add_media((select id from public.tenant where slug = 'media-test'), 'audio', 'audio/mpeg', 1000, 1000, 'mp3');
        assert false, 'student uploaded';
    exception when raise_exception then null;
    end;
end $$;

-- as the outsider: nothing, until the set is public
reset role;
select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000033","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
declare
    pid text := (select v from ids where k = 'media');
    other bigint := (select id from public.tenant where slug = 'media-other');
begin
    assert (select count(*) from public.media_info(array[pid])) = 0, 'outsider sees a private file';
    assert not public.can_read_media_path((select v from ids where k = 'path'));
    assert (select count(*) from public.media) = 0, 'media rows are private to their owner';
    -- and may not put someone else's file into a question
    begin
        perform public.save_set(jsonb_build_object('tenant_id', other, 'title', 'Stolen',
            'questions', jsonb_build_array(jsonb_build_object('text', '![x](media:' || pid || ')',
                'parts', jsonb_build_array(jsonb_build_object('prompt', 'a?', 'answer_type', 'text',
                    'key', '{"accepted":["a"]}'::jsonb))))));
        assert false, 'used a file of someone else';
    exception when raise_exception then assert sqlerrm like '%belongs to someone else%', sqlerrm;
    end;
end $$;

reset role;
update public.question_set set visibility = 'public', published_at = now()
where id = (select v::bigint from ids where k = 'set');

set local role authenticated;
do $$
declare
    pid text := (select v from ids where k = 'media');
    other bigint := (select id from public.tenant where slug = 'media-other');
    sid bigint;
begin
    assert (select count(*) from public.media_info(array[pid])) = 1, 'public set: anyone may load';
    -- a question that reuses a file of a public set (a copy) is fine now
    sid := public.save_set(jsonb_build_object('tenant_id', other, 'title', 'My copy',
        'questions', jsonb_build_array(jsonb_build_object('text', '![x](media:' || pid || ')',
            'parts', jsonb_build_array(jsonb_build_object('prompt', 'a?', 'answer_type', 'text',
                'key', '{"accepted":["a"]}'::jsonb))))));
    assert sid is not null;
end $$;

-- storage policies: the outsider cannot upload to the teacher's path, nor a
-- path without a row; the owner can
reset role;
select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000033","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
begin
    begin
        insert into storage.objects (bucket_id, name, owner) values ('media', (select v from ids where k = 'path'), auth.uid());
        assert false, 'outsider uploaded to the teacher path';
    exception when insufficient_privilege then null;
    end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000031","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
begin
    begin
        insert into storage.objects (bucket_id, name, owner) values ('media', 'ee000000-0000-0000-0000-000000000031/norow.mp3', auth.uid());
        assert false, 'uploaded to a path without a row';
    exception when insufficient_privilege then null;
    end;
    insert into storage.objects (bucket_id, name, owner) values ('media', (select v from ids where k = 'path'), auth.uid());
    assert (select count(*) from storage.objects where bucket_id = 'media' and name = (select v from ids where k = 'path')) = 1;
end $$;

-- pictures (0035): limits, size kept, the same token and rules
reset role;
select set_config('request.jwt.claims', '{"sub":"ee000000-0000-0000-0000-000000000031","role":"authenticated"}', true) \g /dev/null
set local role authenticated;
do $$
declare
    tenant bigint := (select id from public.tenant where slug = 'media-test');
    r jsonb;
begin
    begin
        perform public.add_media(tenant, 'image', 'image/png', 3 * 1024 * 1024, null, 'png', null, 800, 600);
        assert false, 'over 2 MB';
    exception when raise_exception then assert sqlerrm like '%2 MB%', sqlerrm;
    end;
    begin
        perform public.add_media(tenant, 'image', 'image/svg+xml', 1000, null, 'svg', null, 10, 10);
        assert false, 'svg';
    exception when raise_exception then assert sqlerrm like '%.jpg, .png or .webp%', sqlerrm;
    end;
    begin
        perform public.add_media(tenant, 'video', 'video/mp4', 1000, null, 'mp4');
        assert false, 'video';
    exception when raise_exception then null;
    end;
    r := public.add_media(tenant, 'image', 'image/webp', 120000, 999, 'WEBP', null, 1600, 900);
    assert r ->> 'path' like '%.webp', r::text;
    assert (select row(kind, width, height, duration_ms)::text from public.media_info(array[r ->> 'id']))
        = '(image,1600,900,)', 'kind and size kept, no length for a picture';
    -- a picture in a choice counts as used, like any token
    perform public.save_set(jsonb_build_object('tenant_id', tenant, 'title', 'Graphs',
        'questions', jsonb_build_array(jsonb_build_object('text', 'Which graph shows $f$?',
            'parts', jsonb_build_array(jsonb_build_object('prompt', '', 'answer_type', 'choice',
                'choices', jsonb_build_array(
                    jsonb_build_object('id', 'c1', 'text', '![graph A](media:' || (r ->> 'id') || ')'),
                    jsonb_build_object('id', 'c2', 'text', 'none')),
                'key', '{"correct":["c1"]}'::jsonb))))));
    insert into ids values ('picture', r ->> 'id');
end $$;
reset role;
do $$
begin
    -- question_media is not readable by users: checked as the admin
    assert exists (select 1 from public.question_media qm join public.media m on m.id = qm.media_id
                   where m.public_id = (select v from ids where k = 'picture')), 'picture in a choice is recorded';
end $$;

reset role;
\echo media_test: all good
rollback;
