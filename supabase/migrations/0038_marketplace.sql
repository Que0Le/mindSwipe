-- 0038: the marketplace (docs/MARKETPLACE.md), demo version, 2026-12-13.
--
-- Anyone who can author sells their own lists; teachers and authors buy an
-- individual licence with an on-platform euro balance. No money comes in or
-- goes out: every buyer gets demo credit once. Takedown by platform staff.
--
--   platform_staff        users who handle takedowns (a flag, not a tenant)
--   market_setting        one row: demo credit, fee, minimum price, preview size
--   wallet_account        a person's or the platform's account, per currency
--   ledger_txn/_entry     every movement; the entries of a txn add up to 0;
--                         balances are sums, never stored
--   listing               a list on the marketplace (author, price, status)
--   listing_version       a frozen copy of the list's questions, keys included
--   listing_media         files a listing uses; preview ones anyone may load
--   declaration           the author's confirmation, per version
--   licence               one per buyer and listing: individual, for good
--   question_set.licence_id, question.licence_id
--                         where a bought list and its questions came from;
--                         copies keep it, so a licensed question can't be
--                         shared, published or sold again by the buyer
--   takedown_case         reports and staff decisions
--
-- Tables are read and written only through the functions below.

begin;

-- ---------------------------------------------------------------------------
-- Staff and settings
-- ---------------------------------------------------------------------------
create table if not exists public.platform_staff (
    user_id  uuid primary key references auth.users (id) on delete cascade,
    added_at timestamptz not null default now()
);
alter table public.platform_staff enable row level security;

create or replace function public.is_platform_staff()
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.platform_staff where user_id = auth.uid());
$$;

-- Teachers and authors buy (and sell); students don't.
create or replace function public.can_trade()
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.membership m
        where m.user_id = auth.uid() and m.role in ('author', 'teacher', 'tenant_admin'));
$$;

create table if not exists public.market_setting (
    id                  boolean primary key default true check (id),
    currency            text not null default 'EUR',
    demo_credit_cents   int  not null default 10000 check (demo_credit_cents >= 0),
    fee_basis_points    int  not null default 1000 check (fee_basis_points between 0 and 10000),
    min_price_cents     int  not null default 50 check (min_price_cents >= 0),
    max_price_cents     int  not null default 100000,
    preview_max         int  not null default 3,
    declaration_version int  not null default 1
);
insert into public.market_setting default values on conflict do nothing;
alter table public.market_setting enable row level security;

-- ---------------------------------------------------------------------------
-- Wallet and ledger
-- ---------------------------------------------------------------------------
create table if not exists public.wallet_account (
    id         bigint generated always as identity primary key,
    owner_id   uuid references auth.users (id) on delete cascade,
    system     text unique check (system in ('demo_credit', 'fees')),
    currency   text not null default 'EUR',
    created_at timestamptz not null default now(),
    check ((owner_id is null) <> (system is null)),
    unique (owner_id, currency)
);
insert into public.wallet_account (system) values ('demo_credit'), ('fees') on conflict do nothing;

create table if not exists public.ledger_txn (
    id         bigint generated always as identity primary key,
    kind       text not null check (kind in ('demo_credit', 'grant', 'purchase', 'refund', 'adjustment')),
    memo       text not null default '',
    listing_id bigint,
    licence_id bigint,
    reverses   bigint references public.ledger_txn (id),
    created_by uuid default auth.uid(),
    created_at timestamptz not null default now()
);
create table if not exists public.ledger_entry (
    id           bigint generated always as identity primary key,
    txn_id       bigint not null references public.ledger_txn (id),
    account_id   bigint not null references public.wallet_account (id),
    amount_cents bigint not null check (amount_cents <> 0)
);
create index if not exists idx_ledger_entry_account on public.ledger_entry (account_id, txn_id);
create index if not exists idx_ledger_entry_txn on public.ledger_entry (txn_id);
alter table public.wallet_account enable row level security;
alter table public.ledger_txn enable row level security;
alter table public.ledger_entry enable row level security;

create or replace function public.account_of(p_user uuid)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
    aid bigint;
    cur text := (select currency from public.market_setting);
begin
    select id into aid from public.wallet_account where owner_id = p_user and currency = cur;
    if aid is null then
        insert into public.wallet_account (owner_id, currency) values (p_user, cur)
        on conflict (owner_id, currency) do nothing
        returning id into aid;
        if aid is null then
            select id into aid from public.wallet_account where owner_id = p_user and currency = cur;
        end if;
    end if;
    return aid;
end;
$$;

create or replace function public.system_account(p_name text)
returns bigint language sql stable security definer set search_path = '' as $$
    select id from public.wallet_account where system = p_name;
$$;

create or replace function public.account_balance(p_account bigint)
returns bigint language sql stable security definer set search_path = '' as $$
    select coalesce(sum(amount_cents), 0)::bigint from public.ledger_entry where account_id = p_account;
$$;

-- Books one transaction. p_entries: [{account, amount}], adding up to 0.
-- A person's account may not go below zero, except by a refund.
create or replace function public.post_txn(
    p_kind text, p_memo text, p_entries jsonb,
    p_listing bigint default null, p_licence bigint default null, p_reverses bigint default null)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
    tid bigint;
    e jsonb;
    total bigint := 0;
begin
    for e in select * from jsonb_array_elements(p_entries) loop
        total := total + (e ->> 'amount')::bigint;
    end loop;
    if total <> 0 then
        raise exception 'unbalanced transaction (%)', total;
    end if;
    insert into public.ledger_txn (kind, memo, listing_id, licence_id, reverses)
    values (p_kind, coalesce(p_memo, ''), p_listing, p_licence, p_reverses)
    returning id into tid;
    insert into public.ledger_entry (txn_id, account_id, amount_cents)
    select tid, (j ->> 'account')::bigint, (j ->> 'amount')::bigint
    from jsonb_array_elements(p_entries) j
    where (j ->> 'amount')::bigint <> 0;
    if p_kind <> 'refund' and exists (
        select 1 from public.ledger_entry le
        join public.wallet_account a on a.id = le.account_id and a.owner_id is not null
        where le.txn_id = tid and le.amount_cents < 0
          and public.account_balance(a.id) < 0)
    then
        raise exception 'Not enough money in your balance.';
    end if;
    return tid;
end;
$$;

-- The caller's wallet: balance and the latest movements. A trader's first
-- look books the demo credit.
create or replace function public.my_wallet()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    aid bigint;
    st public.market_setting;
begin
    if auth.uid() is null or not public.can_trade() then
        return null;
    end if;
    select * into st from public.market_setting;
    aid := public.account_of(auth.uid());
    if st.demo_credit_cents > 0 and not exists (
        select 1 from public.ledger_entry le join public.ledger_txn t on t.id = le.txn_id
        where le.account_id = aid and t.kind = 'demo_credit')
    then
        perform public.post_txn('demo_credit', 'Demo credit to try the marketplace', jsonb_build_array(
            jsonb_build_object('account', public.system_account('demo_credit'), 'amount', -st.demo_credit_cents),
            jsonb_build_object('account', aid, 'amount', st.demo_credit_cents)));
    end if;
    return jsonb_build_object(
        'currency', st.currency,
        'balance_cents', public.account_balance(aid),
        'fee_basis_points', st.fee_basis_points,
        'min_price_cents', st.min_price_cents,
        'preview_max', st.preview_max,
        'declaration_version', st.declaration_version,
        'staff', public.is_platform_staff(),
        'entries', coalesce((
            select jsonb_agg(x order by x ->> 'at' desc) from (
                select jsonb_build_object(
                    'at', t.created_at, 'kind', t.kind, 'memo', t.memo,
                    'amount_cents', le.amount_cents, 'listing_id', t.listing_id) as x
                from public.ledger_entry le join public.ledger_txn t on t.id = le.txn_id
                where le.account_id = aid
                order by t.created_at desc, t.id desc limit 50) y), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Listings, versions, declarations, licences
-- ---------------------------------------------------------------------------
create table if not exists public.listing (
    id              bigint generated always as identity primary key,
    author_id       uuid not null references auth.users (id),
    tenant_id       bigint not null references public.tenant (id),
    source_set_id   bigint references public.question_set (id) on delete set null,
    status          text not null default 'live' check (status in ('live', 'suspended', 'removed', 'withdrawn')),
    title           text not null check (char_length(title) between 1 and 200),
    description     text not null default '' check (char_length(description) <= 4000),
    subject         text check (char_length(subject) <= 60),
    grade           text check (char_length(grade) <= 40),
    topics          text[] not null default '{}',
    textbook        jsonb not null default '{}'::jsonb,
    price_cents     int not null check (price_cents >= 0),
    currency        text not null default 'EUR',
    current_version int not null default 1,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
create index if not exists idx_listing_author on public.listing (author_id);
create index if not exists idx_listing_source on public.listing (source_set_id);

create table if not exists public.listing_version (
    listing_id   bigint not null references public.listing (id) on delete cascade,
    version      int not null,
    content      jsonb not null,            -- {questions: [{no, text, topic, parts: [{pid, ...save_set part}]}]}
    preview      int[] not null default '{}',  -- question numbers anyone may try
    questions    int not null,
    parts        int not null,
    total_points int not null,
    published_at timestamptz not null default now(),
    primary key (listing_id, version)
);

create table if not exists public.listing_media (
    listing_id bigint not null references public.listing (id) on delete cascade,
    version    int not null,
    media_id   bigint not null references public.media (id),
    in_preview boolean not null default false,
    primary key (listing_id, version, media_id)
);
create index if not exists idx_listing_media_media on public.listing_media (media_id);

create table if not exists public.declaration (
    id           bigint generated always as identity primary key,
    listing_id   bigint not null references public.listing (id) on delete cascade,
    version      int not null,
    user_id      uuid not null references auth.users (id),
    text_version int not null,
    accepted_at  timestamptz not null default now()
);

create table if not exists public.licence (
    id             bigint generated always as identity primary key,
    listing_id     bigint not null references public.listing (id),
    holder_id      uuid not null references auth.users (id) on delete cascade,
    kind           text not null default 'individual' check (kind in ('individual')),
    version_bought int not null,
    price_cents    int not null,
    currency       text not null,
    txn_id         bigint references public.ledger_txn (id),
    granted_at     timestamptz not null default now(),
    blocked_at     timestamptz,
    block_reason   text,
    refunded       boolean not null default false,
    unique (listing_id, holder_id)
);
create index if not exists idx_licence_holder on public.licence (holder_id);

alter table public.question_set add column if not exists licence_id bigint references public.licence (id);
alter table public.question_set add column if not exists origin_version int;
alter table public.question add column if not exists licence_id bigint references public.licence (id);
create index if not exists idx_set_licence on public.question_set (licence_id) where licence_id is not null;
create index if not exists idx_question_licence on public.question (licence_id) where licence_id is not null;

create table if not exists public.takedown_case (
    id               bigint generated always as identity primary key,
    listing_id       bigint not null references public.listing (id),
    reporter_id      uuid default auth.uid() references auth.users (id) on delete set null,
    reporter_contact text check (char_length(reporter_contact) <= 300),
    grounds          text not null check (grounds in ('copyright', 'court_order', 'unlawful', 'false_declaration', 'other')),
    details          text not null check (char_length(details) between 1 and 4000),
    received_at      timestamptz not null default now(),
    status           text not null default 'open' check (status in ('open', 'suspended', 'restored', 'removed', 'dismissed')),
    decision_reasons text,
    decided_by       uuid references auth.users (id),
    decided_at       timestamptz
);

alter table public.listing enable row level security;
alter table public.listing_version enable row level security;
alter table public.listing_media enable row level security;
alter table public.declaration enable row level security;
alter table public.licence enable row level security;
alter table public.takedown_case enable row level security;

-- ---------------------------------------------------------------------------
-- Licence marks follow copies and can't be removed or faked
-- ---------------------------------------------------------------------------
create or replace function public.licence_holder(lid bigint)
returns uuid language sql stable security definer set search_path = '' as $$
    select holder_id from public.licence where id = lid;
$$;

create or replace function public.trg_licence_mark()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
    if current_user in ('authenticated', 'anon') then
        if tg_op = 'UPDATE' and new.licence_id is distinct from old.licence_id then
            raise exception 'The licence of bought material can''t be changed.';
        end if;
        if tg_op = 'INSERT' and new.licence_id is not null
           and public.licence_holder(new.licence_id) is distinct from auth.uid()
        then
            raise exception 'That licence is not yours.';
        end if;
    end if;
    return new;
end;
$$;
drop trigger if exists trg_question_licence on public.question;
create trigger trg_question_licence before insert or update on public.question
    for each row execute function public.trg_licence_mark();
drop trigger if exists trg_set_licence on public.question_set;
create trigger trg_set_licence before insert or update on public.question_set
    for each row execute function public.trg_licence_mark();

-- copies keep the mark (0019 copy_question, 0029 clone_set)
create or replace function public.copy_question(qid bigint, tid bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
    new_id bigint;
begin
    insert into public.question (tenant_id, owner_id, text, topic, licence_id)
    select tid, auth.uid(), q.text, q.topic, q.licence_id from public.question q where q.id = qid
    returning id into new_id;
    if new_id is null then
        raise exception 'question % not found', qid;
    end if;
    insert into public.question_part
        (question_id, position, prompt, answer_type, choices, key, solution, points)
    select new_id, p.position, p.prompt, p.answer_type, p.choices, p.key, p.solution, p.points
    from public.question_part p where p.question_id = qid order by p.position;
    return new_id;
end;
$$;

create or replace function public.clone_set(p_set bigint, p_tenant bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
    src public.question_set;
    new_id bigint;
begin
    select * into src from public.question_set where id = p_set;
    if not found then
        raise exception 'set not found';
    end if;
    insert into public.question_set
        (tenant_id, owner_id, folder, title, description, tags, subject, cloned_from, cloned_version,
         licence_id, origin_version)
    values (p_tenant, auth.uid(), src.folder, src.title, src.description, src.tags, src.subject,
            case when src.pack_id is not null then src.id end,
            case when src.pack_id is not null then src.version end,
            src.licence_id, src.origin_version)
    returning id into new_id;
    perform public.copy_set_items(src.id, new_id, p_tenant);
    return new_id;
end;
$$;

-- The licence a list is bound by: its own, or that of any question in it.
create or replace function public.set_licence(sid bigint)
returns bigint language sql stable security definer set search_path = '' as $$
    select coalesce(
        (select s.licence_id from public.question_set s where s.id = sid),
        (select q.licence_id from public.question_set_item i
         join public.question q on q.id = i.question_id
         where i.set_id = sid and q.licence_id is not null limit 1));
$$;

-- The first unfinished question of a list ("Question 3"), or null.
create or replace function public.set_unfinished(sid bigint)
returns text language sql stable security definer set search_path = '' as $$
    select 'Question ' || x.no
    from (
        select row_number() over (order by i.position, i.question_id) as no, i.question_id
        from public.question_set_item i where i.set_id = sid
    ) x
    where not exists (select 1 from public.question_part p where p.question_id = x.question_id)
       or exists (
            select 1 from public.question_part p
            where p.question_id = x.question_id
              and not public.key_is_complete(p.answer_type, p.key)
              and not public.reveal_ready(p.answer_type, p.solution))
    order by x.no
    limit 1;
$$;

-- 0037 set_visibility, plus: bought material stays private.
create or replace function public.set_visibility(p_set bigint, p_visibility text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    s public.question_set;
    unfinished text;
begin
    select * into s from public.question_set where id = p_set and owner_id = auth.uid() for update;
    if not found then
        raise exception 'Only your own lists can be shared.';
    end if;
    if p_visibility is null or p_visibility not in ('private', 'unlisted', 'public') then
        raise exception 'Choose private, link only or public.';
    end if;
    if p_visibility <> 'private' then
        if public.set_licence(p_set) is not null then
            raise exception 'This list contains bought material: its licence lets you use it with your classes, not share it.';
        end if;
        if not exists (select 1 from public.question_set_item where set_id = p_set) then
            raise exception 'An empty list can''t be shared. Add questions first.';
        end if;
        unfinished := public.set_unfinished(p_set);
        if unfinished is not null then
            raise exception '% still needs an answer (or, for a reveal card, a solution). Finish it before sharing.', unfinished;
        end if;
    end if;
    update public.question_set
    set visibility = p_visibility,
        published_at = case when p_visibility = 'public' then coalesce(published_at, now()) else published_at end
    where id = p_set
    returning * into s;
    return jsonb_build_object('visibility', s.visibility, 'published_at', s.published_at);
end;
$$;

-- No handing out of material whose licence was blocked by a takedown.
create or replace function public.trg_task_licence()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    lid bigint;
begin
    if new.set_id is null then
        return new;
    end if;
    lid := public.set_licence(new.set_id);
    if lid is not null and exists (select 1 from public.licence where id = lid and blocked_at is not null) then
        raise exception 'This material was removed from the marketplace and can''t be handed out any more.';
    end if;
    return new;
end;
$$;
drop trigger if exists trg_task_licence on public.task;
create trigger trg_task_licence before insert on public.task
    for each row execute function public.trg_task_licence();

-- ---------------------------------------------------------------------------
-- Media: preview files for everyone, bought files for the holder
-- ---------------------------------------------------------------------------
create or replace function public.can_read_media(mid bigint)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.media m where m.id = mid and m.owner_id = auth.uid())
        or exists (
            select 1 from public.question_media qm
            where qm.media_id = mid and public.question_visible(qm.question_id))
        or exists (
            select 1 from public.question_media qm
            join public.question_set_item i on i.question_id = qm.question_id
            join public.question_set s on s.id = i.set_id
            where qm.media_id = mid
              and (s.visibility in ('public', 'unlisted') or s.owner_id = auth.uid()))
        or exists (
            select 1 from public.task t, public.media m
            where m.id = mid
              and strpos(t.content::text, '(media:' || m.public_id || ')') > 0
              and (public.teaches_group(t.group_id)
                   or (public.in_group(t.group_id) and t.starts_at <= now())))
        or exists (
            select 1 from public.listing_media lm join public.listing l on l.id = lm.listing_id
            where lm.media_id = mid
              and ((lm.in_preview and l.status = 'live')
                   or exists (select 1 from public.licence c
                              where c.listing_id = l.id and c.holder_id = auth.uid() and c.blocked_at is null)));
$$;

-- 0034 sync_question_media, plus: a file of a listing one holds a licence for.
create or replace function public.sync_question_media(qid bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
    v_owner uuid;
    v_texts text;
    tok text;
    m public.media;
begin
    select q.owner_id, q.text into v_owner, v_texts from public.question q where q.id = qid;
    if not found then
        return;
    end if;
    select v_texts || ' ' || coalesce(string_agg(
               coalesce(p.prompt, '') || ' ' || coalesce(p.solution, '') || ' ' || p.choices::text, ' '), '')
    into v_texts
    from public.question_part p where p.question_id = qid;

    delete from public.question_media where question_id = qid;
    for tok in
        select distinct (regexp_matches(v_texts, '!\[[^\]\n]*\]\(media:([A-Za-z0-9]{6,40})\)', 'g'))[1]
    loop
        select * into m from public.media where public_id = tok;
        if not found then
            raise exception 'Unknown audio "%" in a question: upload it again.', tok;
        end if;
        if m.owner_id is distinct from v_owner and not exists (
            select 1 from public.question_media qm
            where qm.media_id = m.id and qm.question_id <> qid
              and (public.question_visible(qm.question_id)
                   or exists (
                       select 1 from public.question_set_item i
                       join public.question_set s on s.id = i.set_id
                       where i.question_id = qm.question_id and s.visibility in ('public', 'unlisted'))))
           and not exists (
            select 1 from public.listing_media lm
            join public.licence c on c.listing_id = lm.listing_id
            where lm.media_id = m.id and c.holder_id = v_owner and c.blocked_at is null)
        then
            raise exception 'The audio "%" belongs to someone else.', tok;
        end if;
        insert into public.question_media (question_id, media_id) values (qid, m.id)
        on conflict do nothing;
    end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Publishing
-- ---------------------------------------------------------------------------
-- The author's name in the listing's school.
create or replace function public.listing_author(lid bigint)
returns text language sql stable security definer set search_path = '' as $$
    select coalesce(m.display_name, 'Unknown')
    from public.listing l
    left join public.membership m on m.user_id = l.author_id and m.tenant_id = l.tenant_id
    where l.id = lid;
$$;

-- A list frozen for the marketplace, keys included; parts get numbers (pid).
create or replace function public.snapshot_set(sid bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    qs jsonb := '[]'::jsonb;
    q record;
    pt record;
    qno int := 0;
    pid int := 0;
    parts jsonb;
begin
    for q in
        select qq.* from public.question_set_item i join public.question qq on qq.id = i.question_id
        where i.set_id = sid order by i.position, i.question_id
    loop
        qno := qno + 1;
        parts := '[]'::jsonb;
        for pt in select * from public.question_part where question_id = q.id order by position loop
            pid := pid + 1;
            parts := parts || jsonb_build_object(
                'pid', pid, 'prompt', pt.prompt, 'answer_type', pt.answer_type, 'choices', pt.choices,
                'key', pt.key, 'solution', coalesce(pt.solution, ''), 'points', pt.points);
        end loop;
        qs := qs || jsonb_build_object('no', qno, 'text', q.text, 'topic', q.topic, 'parts', parts);
    end loop;
    return jsonb_build_object('questions', qs);
end;
$$;

-- Puts one of the caller's lists on the marketplace, or publishes a new
-- version of its listing. p_meta: title, description, subject, grade, topics,
-- textbook {series, edition, chapters}, price_cents, preview [question numbers].
-- p_declaration: the declaration text version the author confirmed.
create or replace function public.publish_listing(p_set bigint, p_meta jsonb, p_declaration int)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
    s public.question_set;
    st public.market_setting;
    l public.listing;
    v_content jsonb;
    v_prev jsonb;
    v_preview int[];
    v_price int := (p_meta ->> 'price_cents')::int;
    v_version int;
    n_q int;
    n_p int;
    n_pts int;
    unfinished text;
    tok text;
    m public.media;
begin
    select * into st from public.market_setting;
    select * into s from public.question_set where id = p_set and owner_id = auth.uid();
    if not found then
        raise exception 'Only your own lists can be sold.';
    end if;
    if not public.can_author(s.tenant_id) then
        raise exception 'Only teachers and authors can sell.';
    end if;
    if p_declaration is distinct from st.declaration_version then
        raise exception 'Please confirm the declaration first.';
    end if;
    if public.set_licence(p_set) is not null then
        raise exception 'This list contains bought material. Only your own material can be sold.';
    end if;
    if s.pack_id is not null or s.cloned_from is not null then
        raise exception 'Copies of templates can''t be sold.';
    end if;
    if not exists (select 1 from public.question_set_item where set_id = p_set) then
        raise exception 'An empty list can''t be sold. Add questions first.';
    end if;
    unfinished := public.set_unfinished(p_set);
    if unfinished is not null then
        raise exception '% still needs an answer (or, for a reveal card, a solution). Finish it before selling.', unfinished;
    end if;
    if btrim(coalesce(p_meta ->> 'title', '')) = '' then
        raise exception 'Give the listing a title.';
    end if;
    if v_price is null or v_price < 0 or (v_price > 0 and v_price < st.min_price_cents) or v_price > st.max_price_cents then
        raise exception 'The price is 0 € (free) or between % € and % €.',
            to_char(st.min_price_cents / 100.0, 'FM990D00'), to_char(st.max_price_cents / 100.0, 'FM99990');
    end if;

    v_content := public.snapshot_set(p_set);
    n_q := jsonb_array_length(v_content -> 'questions');
    select count(*), coalesce(sum(case when p ->> 'answer_type' = 'reveal' then 0 else (p ->> 'points')::int end), 0)
    into n_p, n_pts
    from jsonb_array_elements(v_content -> 'questions') q, jsonb_array_elements(q -> 'parts') p;
    select coalesce(array_agg(distinct x::int order by x::int), '{}')
    into v_preview
    from jsonb_array_elements_text(coalesce(p_meta -> 'preview', '[]'::jsonb)) x
    where x::int between 1 and n_q;
    if cardinality(v_preview) > st.preview_max then
        raise exception 'At most % preview questions.', st.preview_max;
    end if;

    -- every file in it must be the author's own upload
    for tok in
        select distinct (regexp_matches(v_content::text, '\(media:([A-Za-z0-9]{6,40})\)', 'g'))[1]
    loop
        select * into m from public.media where public_id = tok;
        if not found or m.owner_id is distinct from auth.uid() then
            raise exception 'A picture or recording in this list isn''t your own upload. Only your own files can be sold.';
        end if;
    end loop;

    select * into l from public.listing
    where source_set_id = p_set and author_id = auth.uid() and status in ('live', 'suspended', 'withdrawn')
    order by id desc limit 1;
    if found and l.status = 'suspended' then
        raise exception 'This listing is suspended while a report is checked.';
    end if;

    if not found then
        insert into public.listing (author_id, tenant_id, source_set_id, title, price_cents, currency, current_version)
        values (auth.uid(), s.tenant_id, p_set, btrim(p_meta ->> 'title'), v_price, st.currency, 1)
        returning * into l;
        v_version := 1;
    else
        select content into v_prev from public.listing_version where listing_id = l.id and version = l.current_version;
        v_version := case when v_prev is distinct from v_content then l.current_version + 1 else l.current_version end;
    end if;

    update public.listing set
        title = left(btrim(p_meta ->> 'title'), 200),
        description = left(coalesce(p_meta ->> 'description', ''), 4000),
        subject = nullif(left(btrim(coalesce(p_meta ->> 'subject', '')), 60), ''),
        grade = nullif(left(btrim(coalesce(p_meta ->> 'grade', '')), 40), ''),
        topics = coalesce((select array_agg(left(btrim(t), 60)) from jsonb_array_elements_text(coalesce(p_meta -> 'topics', '[]'::jsonb)) t
                           where btrim(t) <> ''), '{}'),
        textbook = case when jsonb_typeof(p_meta -> 'textbook') = 'object' then p_meta -> 'textbook' else '{}'::jsonb end,
        price_cents = v_price,
        status = 'live',
        current_version = v_version,
        updated_at = now()
    where id = l.id;

    insert into public.listing_version (listing_id, version, content, preview, questions, parts, total_points)
    values (l.id, v_version, v_content, v_preview, n_q, n_p, n_pts)
    on conflict (listing_id, version) do update set preview = excluded.preview;

    delete from public.listing_media where listing_id = l.id and version = v_version;
    insert into public.listing_media (listing_id, version, media_id, in_preview)
    select l.id, v_version, m2.id, bool_or(q.no = any (v_preview))
    from (select (x ->> 'no')::int as no, x::text as body from jsonb_array_elements(v_content -> 'questions') x) q
    cross join lateral regexp_matches(q.body, '\(media:([A-Za-z0-9]{6,40})\)', 'g') as r(arr)
    join public.media m2 on m2.public_id = r.arr[1]
    group by m2.id;

    insert into public.declaration (listing_id, version, user_id, text_version)
    values (l.id, v_version, auth.uid(), p_declaration);
    return l.id;
end;
$$;

create or replace function public.withdraw_listing(p_listing bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
    update public.listing set status = 'withdrawn', updated_at = now()
    where id = p_listing and author_id = auth.uid() and status = 'live';
    if not found then
        raise exception 'Only your own live listings can be withdrawn.';
    end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Finding
-- ---------------------------------------------------------------------------
create or replace function public.listing_card(l public.listing)
returns jsonb language sql stable security definer set search_path = '' as $$
    select jsonb_build_object(
        'id', l.id, 'title', l.title, 'description', l.description, 'subject', l.subject,
        'grade', l.grade, 'topics', to_jsonb(l.topics), 'textbook', l.textbook,
        'price_cents', l.price_cents, 'currency', l.currency, 'status', l.status,
        'version', l.current_version, 'author', public.listing_author(l.id),
        'mine', l.author_id = auth.uid(),
        'owned', exists (select 1 from public.licence c where c.listing_id = l.id and c.holder_id = auth.uid()),
        'buyers', (select count(*) from public.licence c where c.listing_id = l.id),
        'questions', v.questions, 'parts', v.parts, 'preview_count', cardinality(v.preview),
        'published_at', v.published_at, 'created_at', l.created_at)
    from public.listing_version v where v.listing_id = l.id and v.version = l.current_version;
$$;

-- Live listings for a search; every word must match title, description,
-- subject, grade, a topic or the textbook. p_filter: subject, grade,
-- price ('free' | 'paid'), mine (true: my own listings, any status).
create or replace function public.market_search(p_query text default '', p_filter jsonb default '{}'::jsonb, p_limit int default 60)
returns jsonb language sql stable security definer set search_path = '' as $$
    with words as (
        select '%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
        from regexp_split_to_table(btrim(coalesce(p_query, '')), '\s+') w where w <> ''
    )
    select coalesce(jsonb_agg(public.listing_card(x.lr) order by x.buyers desc, (x.lr).created_at desc), '[]'::jsonb)
    from (
        select l as lr, (select count(*) from public.licence c where c.listing_id = l.id) as buyers
        from public.listing l
        where case when coalesce((p_filter ->> 'mine')::boolean, false)
                   then l.author_id = auth.uid()
                   else l.status = 'live' end
          and (coalesce(p_filter ->> 'subject', '') = '' or l.subject = p_filter ->> 'subject')
          and (coalesce(p_filter ->> 'grade', '') = '' or l.grade = p_filter ->> 'grade')
          and (coalesce(p_filter ->> 'price', '') = ''
               or (p_filter ->> 'price' = 'free' and l.price_cents = 0)
               or (p_filter ->> 'price' = 'paid' and l.price_cents > 0))
          and not exists (
              select 1 from words where not (
                  l.title ilike words.pat or l.description ilike words.pat
                  or coalesce(l.subject, '') ilike words.pat or coalesce(l.grade, '') ilike words.pat
                  or l.textbook::text ilike words.pat
                  or exists (select 1 from unnest(l.topics) t where t ilike words.pat)))
        order by l.created_at desc
        limit least(greatest(coalesce(p_limit, 60), 1), 200)
    ) x;
$$;

-- The subjects and grades of live listings, for the filters.
create or replace function public.market_facets()
returns jsonb language sql stable security definer set search_path = '' as $$
    select jsonb_build_object(
        'subjects', coalesce((select jsonb_agg(distinct subject) from public.listing where status = 'live' and subject is not null), '[]'::jsonb),
        'grades', coalesce((select jsonb_agg(distinct grade) from public.listing where status = 'live' and grade is not null), '[]'::jsonb));
$$;

-- One listing as its page shows it: the card, the licence words, and the
-- preview questions in the player's shape (no keys). Live listings for
-- everyone; any status for the author, holders and staff. Null if not found.
create or replace function public.market_listing(p_listing bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    l public.listing;
    v public.listing_version;
    c public.licence;
    preview jsonb := '[]'::jsonb;
    q jsonb;
    p jsonb;
    parts jsonb;
    pno int;
    total int := 0;
begin
    select * into l from public.listing where id = p_listing;
    if not found then
        return null;
    end if;
    select * into c from public.licence where listing_id = l.id and holder_id = auth.uid();
    if l.status <> 'live' and l.author_id is distinct from auth.uid() and c.id is null and not public.is_platform_staff() then
        return null;
    end if;
    select * into v from public.listing_version where listing_id = l.id and version = l.current_version;
    for q in select * from jsonb_array_elements(v.content -> 'questions') loop
        if not ((q ->> 'no')::int = any (v.preview)) then
            continue;
        end if;
        parts := '[]'::jsonb;
        pno := 0;
        for p in select * from jsonb_array_elements(q -> 'parts') loop
            pno := pno + 1;
            parts := parts || jsonb_build_object(
                'id', (p ->> 'pid')::int, 'label', chr(96 + pno), 'prompt', p ->> 'prompt',
                'type', p ->> 'answer_type',
                'points', case when p ->> 'answer_type' = 'reveal' then 0 else (p ->> 'points')::int end,
                'choices', case when p ->> 'answer_type' = 'choice' then p -> 'choices' else '[]'::jsonb end);
            total := total + case when p ->> 'answer_type' = 'reveal' then 0 else (p ->> 'points')::int end;
        end loop;
        preview := preview || jsonb_build_object('id', (q ->> 'no')::int, 'no', jsonb_array_length(preview) + 1,
                                                 'text', q ->> 'text', 'parts', parts);
    end loop;
    return public.listing_card(l) || jsonb_build_object(
        'preview', preview,
        'preview_points', total,
        'topics_in_list', (select coalesce(jsonb_agg(distinct x ->> 'topic'), '[]'::jsonb)
                           from jsonb_array_elements(v.content -> 'questions') x where coalesce(x ->> 'topic', '') <> ''),
        'total_points', v.total_points,
        'my_licence', case when c.id is null then null else jsonb_build_object(
            'id', c.id, 'version_bought', c.version_bought, 'price_cents', c.price_cents,
            'granted_at', c.granted_at, 'blocked', c.blocked_at is not null, 'block_reason', c.block_reason) end);
end;
$$;

-- Grades preview answers against the frozen keys; nothing is kept.
create or replace function public.check_preview(p_listing bigint, p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    l public.listing;
    v public.listing_version;
    a jsonb;
    p jsonb;
    resp jsonb;
    ok boolean;
    v_out jsonb := '[]'::jsonb;
begin
    select * into l from public.listing where id = p_listing and status = 'live';
    if not found then
        raise exception 'This listing is not available.';
    end if;
    select * into v from public.listing_version where listing_id = l.id and version = l.current_version;
    for a in select * from jsonb_array_elements(p_answers) loop
        select x into p
        from jsonb_array_elements(v.content -> 'questions') q, jsonb_array_elements(q -> 'parts') x
        where (q ->> 'no')::int = any (v.preview) and (x ->> 'pid')::int = (a ->> 'part_id')::int;
        if p is null then
            continue;
        end if;
        if p ->> 'answer_type' = 'reveal' then
            v_out := v_out || jsonb_build_object('part_id', (p ->> 'pid')::int, 'response', '{}'::jsonb, 'correct', true,
                'earned', 0, 'points', 0, 'key', null, 'solution', p ->> 'solution', 'trap', null);
            continue;
        end if;
        resp := case when p ->> 'answer_type' = 'choice'
                     then jsonb_build_object('choices', coalesce(a -> 'response' -> 'choices', '[]'::jsonb))
                     else jsonb_build_object('value', left(coalesce(a -> 'response' ->> 'value', ''), 200)) end;
        ok := public.part_correct(p ->> 'answer_type', p -> 'key', resp);
        v_out := v_out || jsonb_build_object(
            'part_id', (p ->> 'pid')::int, 'response', resp, 'correct', ok,
            'earned', case when ok then (p ->> 'points')::int else 0 end, 'points', (p ->> 'points')::int,
            'key', case p ->> 'answer_type' when 'number' then p -> 'key' -> 'value'
                                            when 'text' then p -> 'key' -> 'accepted'
                                            else p -> 'key' -> 'correct' end,
            'solution', p ->> 'solution', 'trap', null);
        p := null;
    end loop;
    return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- Buying
-- ---------------------------------------------------------------------------
-- A copy of version p_version of a listing in the holder's library.
create or replace function public.licence_copy(p_licence bigint, p_version int, p_tenant bigint)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
    c public.licence;
    l public.listing;
    v public.listing_version;
    sid bigint;
    qid bigint;
    q jsonb;
    p jsonb;
    qpos int := 0;
    ppos int;
begin
    select * into c from public.licence where id = p_licence;
    select * into l from public.listing where id = c.listing_id;
    select * into v from public.listing_version where listing_id = l.id and version = p_version;
    insert into public.question_set (tenant_id, owner_id, title, folder, description, tags, subject, licence_id, origin_version)
    values (p_tenant, c.holder_id,
            l.title || case when p_version > 1 then ' (v' || p_version || ')' else '' end,
            'Marketplace',
            'Bought from ' || public.listing_author(l.id) || ' on the marketplace.',
            l.topics, l.subject, c.id, p_version)
    returning id into sid;
    for q in select * from jsonb_array_elements(v.content -> 'questions') loop
        qpos := qpos + 1;
        insert into public.question (tenant_id, owner_id, text, topic, licence_id)
        values (p_tenant, c.holder_id, q ->> 'text', q ->> 'topic', c.id)
        returning id into qid;
        ppos := 0;
        for p in select * from jsonb_array_elements(q -> 'parts') loop
            insert into public.question_part (question_id, position, prompt, answer_type, choices, key, solution, points)
            values (qid, ppos, coalesce(p ->> 'prompt', ''), p ->> 'answer_type', coalesce(p -> 'choices', '[]'::jsonb),
                    coalesce(p -> 'key', '{}'::jsonb), nullif(p ->> 'solution', ''), (p ->> 'points')::int);
            ppos := ppos + 1;
        end loop;
        insert into public.question_set_item (set_id, question_id, position) values (sid, qid, qpos);
    end loop;
    return sid;
end;
$$;

-- Buys a listing for the caller: books the money (author gets the price less
-- the platform fee), grants the licence, puts a copy into the library of
-- school p_tenant. Returns {set_id, licence_id, balance_cents}.
create or replace function public.buy_listing(p_listing bigint, p_tenant bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    l public.listing;
    st public.market_setting;
    lic bigint;
    tid bigint;
    fee bigint;
    buyer bigint;
    sid bigint;
begin
    if not public.can_trade() or not public.can_author(p_tenant) then
        raise exception 'Only teachers and authors can buy on the marketplace.';
    end if;
    select * into l from public.listing where id = p_listing for update;
    if not found or l.status <> 'live' then
        raise exception 'This listing is not available.';
    end if;
    if l.author_id = auth.uid() then
        raise exception 'This is your own listing.';
    end if;
    if exists (select 1 from public.licence where listing_id = l.id and holder_id = auth.uid()) then
        raise exception 'You already have this list. Find it in your library under "Marketplace".';
    end if;
    select * into st from public.market_setting;
    perform public.my_wallet();   -- books the demo credit, if not yet
    buyer := public.account_of(auth.uid());
    if l.price_cents > 0 then
        if public.account_balance(buyer) < l.price_cents then
            raise exception 'Not enough money in your balance.';
        end if;
        fee := round(l.price_cents * st.fee_basis_points / 10000.0);
        tid := public.post_txn('purchase', l.title, jsonb_build_array(
            jsonb_build_object('account', buyer, 'amount', -l.price_cents),
            jsonb_build_object('account', public.account_of(l.author_id), 'amount', l.price_cents - fee),
            jsonb_build_object('account', public.system_account('fees'), 'amount', fee)),
            l.id);
    end if;
    insert into public.licence (listing_id, holder_id, version_bought, price_cents, currency, txn_id)
    values (l.id, auth.uid(), l.current_version, l.price_cents, l.currency, tid)
    returning id into lic;
    if tid is not null then
        update public.ledger_txn set licence_id = lic where id = tid;
    end if;
    sid := public.licence_copy(lic, l.current_version, p_tenant);
    return jsonb_build_object('set_id', sid, 'licence_id', lic, 'balance_cents', public.account_balance(buyer));
end;
$$;

-- A holder takes the newest version as a new copy (theirs stays as it is).
create or replace function public.take_listing_update(p_licence bigint, p_tenant bigint)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
    c public.licence;
    l public.listing;
    sid bigint;
begin
    select * into c from public.licence where id = p_licence and holder_id = auth.uid();
    if not found then
        raise exception 'licence not found';
    end if;
    if c.blocked_at is not null then
        raise exception 'This material was removed from the marketplace.';
    end if;
    if not public.can_author(p_tenant) then
        raise exception 'Only teachers and authors can do that.';
    end if;
    select * into l from public.listing where id = c.listing_id;
    if l.current_version <= c.version_bought then
        raise exception 'You already have the newest version.';
    end if;
    sid := public.licence_copy(c.id, l.current_version, p_tenant);
    update public.licence set version_bought = l.current_version where id = c.id;
    return sid;
end;
$$;

-- Where one of the caller's lists came from, for the library: null if it is
-- not bought material.
create or replace function public.set_origin(p_set bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    lid bigint;
    c public.licence;
    l public.listing;
begin
    if not exists (select 1 from public.question_set where id = p_set and owner_id = auth.uid()) then
        return null;
    end if;
    lid := public.set_licence(p_set);
    if lid is null then
        return null;
    end if;
    select * into c from public.licence where id = lid;
    select * into l from public.listing where id = c.listing_id;
    return jsonb_build_object(
        'listing_id', l.id, 'title', l.title, 'author', public.listing_author(l.id),
        'listing_status', l.status, 'current_version', l.current_version,
        'origin_version', (select origin_version from public.question_set where id = p_set),
        'licence_id', c.id, 'kind', c.kind, 'version_bought', c.version_bought,
        'price_cents', c.price_cents, 'currency', c.currency, 'granted_at', c.granted_at,
        'order_no', c.txn_id, 'mine', c.holder_id = auth.uid(),
        'blocked', c.blocked_at is not null, 'block_reason', c.block_reason);
end;
$$;

-- The credit line for a handed-out list ("© P1 · adapted by T1"), for its
-- students and teachers; null if it holds no bought material.
create or replace function public.task_credit(p_task bigint)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
    t public.task;
    lid bigint;
    l public.listing;
    c public.licence;
    teacher text;
begin
    select * into t from public.task where id = p_task;
    if not found or not (public.teaches_group(t.group_id) or public.in_group(t.group_id)) or t.set_id is null then
        return null;
    end if;
    lid := public.set_licence(t.set_id);
    if lid is null then
        return null;
    end if;
    select * into c from public.licence where id = lid;
    select * into l from public.listing where id = c.listing_id;
    select coalesce(m.display_name, '') into teacher
    from public.membership m where m.user_id = c.holder_id and m.tenant_id = t.tenant_id;
    return '© ' || public.listing_author(l.id) || ', “' || l.title || '”'
        || case when coalesce(teacher, '') <> '' then ' · used and adapted by ' || teacher || ' under licence' else '' end;
end;
$$;

-- The author's sales: listings with buyers and income, and the latest sales.
create or replace function public.my_sales()
returns jsonb language sql stable security definer set search_path = '' as $$
    select jsonb_build_object(
        'listings', coalesce((
            select jsonb_agg(public.listing_card(l) || jsonb_build_object(
                'income_cents', coalesce((
                    select sum(le.amount_cents) from public.ledger_entry le
                    join public.ledger_txn t on t.id = le.txn_id
                    join public.wallet_account a on a.id = le.account_id
                    where t.listing_id = l.id and a.owner_id = auth.uid()), 0),
                'source_set_id', l.source_set_id) order by l.created_at desc)
            from public.listing l where l.author_id = auth.uid()), '[]'::jsonb),
        'sales', coalesce((
            select jsonb_agg(x order by x ->> 'at' desc) from (
                select jsonb_build_object(
                    'at', c.granted_at, 'listing', l.title, 'version', c.version_bought,
                    'buyer', coalesce((select m.display_name from public.membership m
                                       where m.user_id = c.holder_id order by m.id limit 1), 'Someone'),
                    'price_cents', c.price_cents, 'refunded', c.refunded) as x
                from public.licence c join public.listing l on l.id = c.listing_id
                where l.author_id = auth.uid()
                order by c.granted_at desc limit 50) y), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------------------
-- Takedown
-- ---------------------------------------------------------------------------
create or replace function public.report_listing(p_listing bigint, p_grounds text, p_details text, p_contact text default null)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
    cid bigint;
begin
    if auth.uid() is null then
        raise exception 'Sign in to report.';
    end if;
    if not exists (select 1 from public.listing where id = p_listing) then
        raise exception 'listing not found';
    end if;
    if btrim(coalesce(p_details, '')) = '' then
        raise exception 'Say what is wrong, and where.';
    end if;
    if exists (select 1 from public.takedown_case
               where listing_id = p_listing and reporter_id = auth.uid() and status in ('open', 'suspended')) then
        raise exception 'You reported this listing already; mindSwipe is checking it.';
    end if;
    insert into public.takedown_case (listing_id, grounds, details, reporter_contact)
    values (p_listing, p_grounds, left(btrim(p_details), 4000), nullif(left(btrim(coalesce(p_contact, '')), 300), ''))
    returning id into cid;
    return cid;
end;
$$;

create or replace function public.staff_cases()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
    if not public.is_platform_staff() then
        raise exception 'For platform staff only.';
    end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', k.id, 'listing_id', l.id, 'listing', l.title, 'listing_status', l.status,
            'author', public.listing_author(l.id), 'grounds', k.grounds, 'details', k.details,
            'contact', k.reporter_contact,
            'reporter', (select m.display_name from public.membership m where m.user_id = k.reporter_id order by m.id limit 1),
            'received_at', k.received_at, 'status', k.status, 'reasons', k.decision_reasons,
            'decided_at', k.decided_at,
            'buyers', (select count(*) from public.licence c where c.listing_id = l.id),
            'paid_buyers', (select count(*) from public.licence c where c.listing_id = l.id and c.price_cents > 0 and not c.refunded))
            order by (k.status in ('open', 'suspended')) desc, k.received_at desc)
        from public.takedown_case k join public.listing l on l.id = k.listing_id), '[]'::jsonb);
end;
$$;

-- p_action: suspend (hide while checking) · restore · remove · dismiss.
-- remove with p_block: buyers' copies can't be handed out again and lists
-- already handed out are archived (students no longer see them);
-- with p_refund: each paid sale is reversed from the author to the buyer.
create or replace function public.staff_decide(p_case bigint, p_action text, p_reasons text,
                                               p_block boolean default false, p_refund boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    k public.takedown_case;
    c record;
    n_blocked int := 0;
    n_tasks int := 0;
    n_refunds int := 0;
begin
    if not public.is_platform_staff() then
        raise exception 'For platform staff only.';
    end if;
    select * into k from public.takedown_case where id = p_case for update;
    if not found then
        raise exception 'case not found';
    end if;
    if p_action not in ('suspend', 'restore', 'remove', 'dismiss') then
        raise exception 'unknown action';
    end if;
    if btrim(coalesce(p_reasons, '')) = '' and p_action <> 'suspend' then
        raise exception 'Give the reasons: both sides are told.';
    end if;

    update public.listing set
        status = case p_action when 'suspend' then 'suspended' when 'restore' then 'live'
                               when 'remove' then 'removed' else status end,
        updated_at = now()
    where id = k.listing_id;

    if p_action = 'remove' and p_block then
        update public.licence set blocked_at = now(), block_reason = btrim(p_reasons)
        where listing_id = k.listing_id and blocked_at is null;
        get diagnostics n_blocked = row_count;
        update public.task t set archived_at = now()
        where t.archived_at is null and t.set_id is not null
          and public.set_licence(t.set_id) in (select id from public.licence where listing_id = k.listing_id);
        get diagnostics n_tasks = row_count;
    end if;
    if p_action = 'remove' and p_refund then
        for c in select * from public.licence where listing_id = k.listing_id and price_cents > 0 and not refunded and txn_id is not null loop
            perform public.post_txn('refund', 'Refund: ' || (select title from public.listing where id = k.listing_id),
                (select jsonb_agg(jsonb_build_object('account', le.account_id, 'amount', -le.amount_cents))
                 from public.ledger_entry le where le.txn_id = c.txn_id),
                k.listing_id, c.id, c.txn_id);
            update public.licence set refunded = true where id = c.id;
            n_refunds := n_refunds + 1;
        end loop;
    end if;

    update public.takedown_case set
        status = case p_action when 'suspend' then 'suspended' when 'restore' then 'restored'
                               when 'remove' then 'removed' else 'dismissed' end,
        decision_reasons = nullif(btrim(coalesce(p_reasons, '')), ''),
        decided_by = auth.uid(), decided_at = now()
    where id = p_case;
    return jsonb_build_object('blocked_licences', n_blocked, 'archived_tasks', n_tasks, 'refunds', n_refunds);
end;
$$;

-- Staff: credit (or with a negative amount, debit) someone's balance.
create or replace function public.staff_grant(p_user uuid, p_cents bigint, p_memo text)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
begin
    if not public.is_platform_staff() then
        raise exception 'For platform staff only.';
    end if;
    return public.post_txn('grant', coalesce(p_memo, 'Credit from mindSwipe'), jsonb_build_array(
        jsonb_build_object('account', public.system_account('demo_credit'), 'amount', -p_cents),
        jsonb_build_object('account', public.account_of(p_user), 'amount', p_cents)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: only the functions a client calls
-- ---------------------------------------------------------------------------
revoke all on public.platform_staff, public.market_setting, public.wallet_account, public.ledger_txn,
              public.ledger_entry, public.listing, public.listing_version, public.listing_media,
              public.declaration, public.licence, public.takedown_case from anon, authenticated;

do $$
declare
    f text;
begin
    foreach f in array array[
        'is_platform_staff()', 'can_trade()', 'licence_holder(bigint)', 'account_of(uuid)', 'system_account(text)', 'account_balance(bigint)',
        'post_txn(text, text, jsonb, bigint, bigint, bigint)', 'my_wallet()', 'set_licence(bigint)',
        'set_unfinished(bigint)', 'listing_author(bigint)', 'snapshot_set(bigint)',
        'publish_listing(bigint, jsonb, int)', 'withdraw_listing(bigint)', 'listing_card(public.listing)',
        'market_search(text, jsonb, int)', 'market_facets()', 'market_listing(bigint)', 'check_preview(bigint, jsonb)',
        'licence_copy(bigint, int, bigint)', 'buy_listing(bigint, bigint)', 'take_listing_update(bigint, bigint)',
        'set_origin(bigint)', 'task_credit(bigint)', 'my_sales()', 'report_listing(bigint, text, text, text)',
        'staff_cases()', 'staff_decide(bigint, text, text, boolean, boolean)', 'staff_grant(uuid, bigint, text)']
    loop
        execute format('revoke execute on function public.%s from public, anon', f);
    end loop;
    foreach f in array array[
        'my_wallet()', 'publish_listing(bigint, jsonb, int)', 'withdraw_listing(bigint)',
        'market_search(text, jsonb, int)', 'market_facets()', 'market_listing(bigint)', 'check_preview(bigint, jsonb)',
        'buy_listing(bigint, bigint)', 'take_listing_update(bigint, bigint)', 'set_origin(bigint)',
        'task_credit(bigint)', 'my_sales()', 'report_listing(bigint, text, text, text)',
        'staff_cases()', 'staff_decide(bigint, text, text, boolean, boolean)', 'staff_grant(uuid, bigint, text)']
    loop
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end;
$$;

notify pgrst, 'reload schema';

commit;
