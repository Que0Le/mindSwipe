-- 0036: drop the old feed world.
--
-- The app is the classroom (sets, tasks, groups) and public sets in Explore.
-- The swipe feed of single cards (post) with its attempts, likes, views,
-- comments, playlists, assignments, topic follows, spaced review and the
-- teacher analytics built on them has no screen any more. Both servers hold
-- 0 posts. Nothing here CASCADEs: if something still depends on these
-- objects, the migration fails instead of taking it along.
--
-- Kept on purpose: selected_is_correct (part_correct uses it), gen_public_id
-- (media uses it), group_note and group_roster (classroom, 0019).

begin;

-- views over the old tables, dependents first
drop view if exists public.my_assignment_progress;
drop view if exists public.my_stats;
drop view if exists public.my_topic_mastery;
drop view if exists public.my_post_result;
drop view if exists public.my_review;
drop view if exists public.assignment_post;
drop view if exists public.card_distractors;
drop view if exists public.class_roster;
drop view if exists public.class_topic_mastery;
drop view if exists public.playlist_difficulty;
drop view if exists public.student_effort;
drop view if exists public.student_subject_effort;
drop view if exists public.student_topic_mastery;
drop view if exists public.topic_count;

-- tables, children first
drop table if exists public.comment;
drop table if exists public.reaction;
drop table if exists public.view_event;
drop table if exists public.attempt;
drop table if exists public.assignment;
drop table if exists public.playlist_item;
drop table if exists public.playlist;
drop table if exists public.topic_interest;
drop table if exists public.post;

-- functions only the old tables used
drop function if exists public.set_attempt_session_seq();
drop function if exists public.stamp_comment_review();
drop function if exists public.stamp_post_review();
drop function if exists public.staff_sees_user(uuid);

drop type if exists public.moderation_status;

commit;
