-- The marketplace's staff demo account: "mindSwipe Support" (support@mindswipe.demo,
-- password demo1234). Staff decide on reports (takedown cases) at /market/staff.
-- A member of the public network (tenant 1) as an author, so it has the
-- marketplace; platform_staff makes it staff. Run again: nothing changes.
--
--   ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres' < supabase/seed/market/support.sql
--
-- On the VPS, set a random password afterwards (as for the other accounts).
do $$
declare
    uid uuid := '5f000000-0000-0000-0000-000000000001'; -- not 51…/52… (teachers, students)
begin
    if not exists (select 1 from auth.users where id = uid) then
        insert into auth.users (
            instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
            raw_app_meta_data, raw_user_meta_data, is_anonymous,
            confirmation_token, recovery_token, email_change_token_new, email_change,
            email_change_token_current, phone_change, phone_change_token, reauthentication_token
        ) values (
            '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', 'support@mindswipe.demo',
            extensions.crypt('demo1234', extensions.gen_salt('bf', 6)), now(), now(), now(),
            '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, false, '', '', '', '', '', '', '', ''
        );
        insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
        values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', 'support@mindswipe.demo', 'email_verified', true),
                'email', now(), now());
    end if;
    insert into public.membership (user_id, tenant_id, role, display_name)
    values (uid, 1, 'author', 'mindSwipe Support')
    on conflict do nothing;
    insert into public.platform_staff (user_id) values (uid) on conflict do nothing;
end $$;
select 'staff: ' || string_agg(m.display_name, ', ') from public.platform_staff p join public.membership m on m.user_id = p.user_id;
