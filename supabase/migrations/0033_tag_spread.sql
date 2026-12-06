-- Explore's tag chips: a spread across authors (2026-12-07).
--
-- explore_tags() used to list the most used tags, ties alphabetically. One
-- author with many sets (the OCP bank: 11 sets, a tag per chapter) then filled
-- every chip. Now the chips go round the authors: each author's best tag
-- first, then each one's second, and so on. An author's tags are ranked by how
-- many of their sets use them, then by where they stand in the sets' lists.
-- Within a round, authors whose sets have more learners come first. The count
-- on a chip is still the number of public sets with that tag.

create or replace function public.explore_tags(p_limit int default 20)
returns jsonb language sql stable security definer set search_path = '' as $$
    with pub as (
        select s.id, s.owner_id, s.tags from public.question_set s where s.visibility = 'public'
    ),
    used as (            -- one row per author and tag
        select p.owner_id, t.tag, count(*) as uses, min(t.ord) as first_ord
        from pub p, unnest(p.tags) with ordinality t(tag, ord)
        group by p.owner_id, t.tag
    ),
    ranked as (          -- 1 = the author's best tag
        select u.owner_id, u.tag,
               row_number() over (partition by u.owner_id order by u.uses desc, u.first_ord, u.tag) as round
        from used u
    ),
    authors as (
        select o.owner_id,
               (select count(distinct a.user_id) from public.practice_answer a
                join pub p on p.id = a.set_id where p.owner_id = o.owner_id) as learners
        from (select distinct owner_id from pub) o
    ),
    best as (            -- a tag several authors use counts in its earliest round
        select distinct on (r.tag) r.tag, r.round, au.learners
        from ranked r join authors au on au.owner_id = r.owner_id
        order by r.tag, r.round, au.learners desc
    ),
    sets as (
        select t as tag, count(*) as n from pub, unnest(pub.tags) t group by t
    )
    select coalesce(jsonb_agg(jsonb_build_object('tag', x.tag, 'sets', x.n)
                              order by x.round, x.learners desc, x.n desc, x.tag), '[]'::jsonb)
    from (
        select b.tag, b.round, b.learners, s.n
        from best b join sets s on s.tag = b.tag
        order by b.round, b.learners desc, s.n desc, b.tag
        limit least(greatest(coalesce(p_limit, 20), 1), 50)
    ) x;
$$;
