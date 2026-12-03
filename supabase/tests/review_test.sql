-- Tests public.my_review (migration 0018). Writes nothing: it ends in rollback.
--
--   ssh dev1-u26 "docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres" < supabase/tests/review_test.sql
--
-- Brings its own cards, school, student and teacher, so it runs on any dataset.
begin;

insert into auth.users (id) values
    ('eeeeeeee-0000-0000-0000-000000000001'),   -- the student
    ('eeeeeeee-0000-0000-0000-000000000002');   -- their teacher
insert into public.tenant (kind, name, slug) values ('paid', 'Review test school', 'review-test');
insert into public.membership (tenant_id, user_id, role)
select id, u, r::public.app_role from public.tenant,
    (values ('eeeeeeee-0000-0000-0000-000000000001'::uuid, 'student'),
            ('eeeeeeee-0000-0000-0000-000000000002'::uuid, 'teacher')) as m(u, r)
where slug = 'review-test';

-- eight approved public cards, answer "a"
with c as (
    insert into public.post (tenant_id, prompt, choices, answer, visibility, status)
    select 1, 'Review test card ' || i,
           '[{"id":"a","text":"right"},{"id":"b","text":"wrong"}]'::jsonb, '{"correct":["a"]}'::jsonb,
           'public', 'approved'
    from generate_series(1, 8) i
    returning id, answer
)
select 1 \g /dev/null

create temp table card as
select row_number() over (order by id) as n, id, answer -> 'correct' as right_pick
from public.post
where status = 'approved' and visibility = 'public' and prompt like 'Review test card %'
order by id limit 8;

-- (card, days ago, correct?)
insert into public.attempt (user_id, post_id, selected, created_at)
select 'eeeeeeee-0000-0000-0000-000000000001', c.id,
       case when h.ok then c.right_pick else '["no-such-choice"]'::jsonb end,
       (((now() at time zone 'Europe/Berlin')::date - h.ago) + time '12:00')
           at time zone 'Europe/Berlin'
from (values
    (1, 1, false),                                    -- wrong yesterday
    (2, 3, true),                                     -- 1 correct day
    (3, 8, true), (3, 7, true),                       -- 2 correct days
    (4, 40, true), (4, 30, true), (4, 25, true), (4, 21, true),  -- 4 correct days
    (5, 2, false), (5, 2, true),                      -- same-day retry
    (6, 9, true), (6, 5, false), (6, 4, true),        -- wrong resets
    (7, 0, true),                                     -- answered today
    (8, 5, true), (8, 5, true)                        -- twice on one day = 1
) as h(n, ago, ok)
join card c on c.n = h.n;

grant select on card to authenticated;
select set_config('request.jwt.claims',
    '{"sub":"eeeeeeee-0000-0000-0000-000000000001","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
declare
    today date := (now() at time zone 'Europe/Berlin')::date;
    bad text;
begin
    -- (card, streak, due in days from today)
    select string_agg(format('card %s: got streak %s due %s is_due %s',
                             e.n, r.streak, r.due_on - today, r.is_due), '; ')
    into bad
    from (values (1,0,0), (2,1,0), (3,2,0), (4,4,0), (5,0,-1), (6,1,-1), (7,1,3), (8,1,-2))
         as e(n, streak, due_in)
    join card c on c.n = e.n
    left join public.my_review r on r.post_id = c.id
    where r.streak is distinct from e.streak
       or r.due_on - today is distinct from e.due_in
       or r.is_due is distinct from (e.due_in <= 0);
    assert bad is null, bad;
    assert (select count(*) from public.my_review) = 8, 'expected exactly 8 rows';
end $$;

-- A teacher can read the class's attempts; the schedule must still be their own.
reset role;
select set_config('request.jwt.claims',
    '{"sub":"eeeeeeee-0000-0000-0000-000000000002","role":"authenticated"}', true) \g /dev/null
set local role authenticated;

do $$
begin
    assert (select count(*) from public.attempt) >
           (select count(*) from public.attempt where user_id = auth.uid()),
           'test needs a teacher who can see other users'' attempts';
    assert (select count(*) from public.my_review) =
           (select count(distinct a.post_id) from public.attempt a
            join public.post p on p.id = a.post_id and p.status = 'approved'
            where a.user_id = auth.uid()),
           'teacher schedule includes other users'' cards';
end $$;

\echo review_test: OK
rollback;
