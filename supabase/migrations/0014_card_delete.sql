-- mindSwipe Phase 2, build-2 — delete a card (post) from the studio.
--
-- Deleting a post must clean up everything that references it. comment and
-- playlist_item already cascade (0004); add the same to the activity tables so
-- a card with attempts/reactions/views can be removed. Then open an RLS delete
-- policy: an author may delete their own card, staff any card in the tenant.

alter table public.attempt    drop constraint attempt_post_id_fkey;
alter table public.attempt    add  constraint attempt_post_id_fkey
    foreign key (post_id) references public.post (id) on delete cascade;

alter table public.reaction   drop constraint reaction_post_id_fkey;
alter table public.reaction   add  constraint reaction_post_id_fkey
    foreign key (post_id) references public.post (id) on delete cascade;

alter table public.view_event drop constraint view_event_post_id_fkey;
alter table public.view_event add  constraint view_event_post_id_fkey
    foreign key (post_id) references public.post (id) on delete cascade;

create policy post_delete on public.post
    for delete to authenticated
    using (created_by = auth.uid() or public.is_staff(tenant_id));

grant delete on public.post to authenticated;

notify pgrst, 'reload schema';
