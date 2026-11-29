-- mindSwipe Phase 2 — spaced repetition ("Due today").
--
-- The schedule is not stored: it is derived from the caller's own attempts, so
-- existing history counts and clearing activity resets it. To change the
-- intervals, change this view.
--
--   streak = distinct days answered correctly since the last wrong day
--            (a retry on the same day as a wrong answer does not count)
--   due    = last answer day + 1 / 3 / 7 / 21 days for streak 0 / 1 / 2 / 3+
--
-- Days are Europe/Berlin calendar days.
--
-- The auth.uid() filter is required: staff can read their students' attempts
-- (attempt_read_staff), so RLS alone would mix those into a teacher's schedule.

create view public.my_review with (security_invoker = true) as
with mine as (
    select a.post_id,
           (a.created_at at time zone 'Europe/Berlin')::date            as day,
           public.selected_is_correct(a.selected, p.answer -> 'correct') as correct
    from public.attempt a
    join public.post p on p.id = a.post_id and p.status = 'approved'
    where a.user_id = auth.uid()
),
marked as (
    select mine.*,
           max(day) filter (where not correct) over (partition by post_id) as wrong_day
    from mine
),
per_card as (
    select post_id,
           max(day) as last_on,
           count(distinct day) filter (
               where correct and (wrong_day is null or day > wrong_day)
           )::int as streak
    from marked
    group by post_id
),
scheduled as (
    select post_id, streak, last_on,
           last_on + case streak when 0 then 1 when 1 then 3 when 2 then 7 else 21 end as due_on
    from per_card
)
select post_id, streak, last_on, due_on,
       due_on <= (now() at time zone 'Europe/Berlin')::date as is_due
from scheduled;

grant select on public.my_review to authenticated;

notify pgrst, 'reload schema';
