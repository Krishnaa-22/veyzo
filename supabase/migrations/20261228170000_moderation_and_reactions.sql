-- VEYZO: reports that reach the moderators, hiding instead of deleting, and emoji reactions.
-- Run after 20261228160000_reviews.sql.
--
-- For moderators, in the Supabase SQL Editor:
--   select * from private.open_reports;                              what was reported
--   select private.moderate('<report id>', 'hide', 'why');           nobody sees it any more
--   select private.moderate('<report id>', 'dismiss', 'why');        it may stay
--   select private.moderate('<report id>', 'show', 'why');           undo a hide

begin;

-- ---- hidden things stay in the database, but nobody gets them ----

alter table public.requests add column hidden_at timestamptz(3);
alter table public.messages add column hidden_at timestamptz(3);
alter table public.experiences add column hidden_at timestamptz(3);

-- ---- who moderates. Nobody can add themselves: only the Supabase dashboard writes here ----

create table public.moderators (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  added_at timestamptz(3) not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('message', 'community')),
  reporter_id uuid references public.profiles (id) on delete set null,
  about_id uuid references public.profiles (id) on delete set null,
  community_id uuid references public.communities (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  experience_id uuid references public.experiences (id) on delete set null,
  -- What it said when it was reported, in case the writer changes or deletes it afterwards.
  content text not null,
  state text not null default 'open' check (state in ('open', 'hidden', 'dismissed')),
  created_at timestamptz(3) not null default now()
);

create unique index reports_message_once on public.reports (reporter_id, message_id) where kind = 'message';
create unique index reports_community_once on public.reports (reporter_id, community_id) where kind = 'community';
create index reports_open on public.reports (created_at) where state = 'open';

-- Everything a moderator did. Only added to, never changed.
create table public.moderation_log (
  id bigint generated always as identity primary key,
  report_id uuid references public.reports (id) on delete set null,
  -- Empty when it was done in the Supabase dashboard.
  moderator_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('hide', 'show', 'dismiss')),
  note text not null default '',
  created_at timestamptz(3) not null default now()
);

-- One reaction per person and message. An empty emoji means it was taken back.
create table public.message_reactions (
  message_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  community_id uuid not null,
  emoji text check (emoji in ('👍', '❤️', '😂', '😮', '🤔', '🙏')),
  primary key (message_id, user_id),
  foreign key (message_id, community_id) references public.messages (id, community_id) on delete cascade
);

create index message_reactions_community on public.message_reactions (community_id);

alter table public.moderators enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_log enable row level security;
alter table public.message_reactions enable row level security;
revoke all on public.moderators, public.reports, public.moderation_log, public.message_reactions
  from anon, authenticated;

-- ---- the rules from before, now without hidden things ----

-- Nobody is a member of a hidden community: that shuts its chat, its reviews and its list of people at once.
create or replace function private.is_member(community uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_members m
    join public.communities c on c.id = m.community_id
    join public.requests r on r.id = c.request_id
    where m.community_id = community and m.user_id = (select auth.uid()) and r.hidden_at is null
  );
$$;

alter policy "Members can read messages" on public.messages
  using (hidden_at is null and private.is_member(community_id));

grant select on public.message_reactions to authenticated;

create policy "Members can see reactions"
  on public.message_reactions for select to authenticated
  using (private.is_member(community_id));

create or replace function public.public_requests()
returns table (
  id uuid, share_id uuid,
  product text, category text, variant text, variant_unsure boolean,
  budget_mode text, budget_min integer, budget_max integer,
  priorities text[], note text, visibility text,
  created_at timestamptz, closes_at timestamptz, closed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.share_id,
         r.product, r.category, r.variant, r.variant_unsure,
         r.budget_mode, r.budget_min, r.budget_max,
         r.priorities, r.note, r.visibility,
         r.created_at, r.closes_at, r.closed_at
  from public.requests r
  where r.visibility = 'public' and r.closed_at is null and r.closes_at > now()
    and r.hidden_at is null
    and r.owner_id <> (select auth.uid())
  order by r.created_at desc
  limit 60;
$$;

create or replace function public.shared_request(link_id uuid)
returns table (
  product text, category text, variant text, variant_unsure boolean,
  budget_mode text, budget_min integer, budget_max integer,
  priorities text[], note text, visibility text,
  created_at timestamptz, closes_at timestamptz, closed_at timestamptz, is_owner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.product, r.category, r.variant, r.variant_unsure,
         r.budget_mode, r.budget_min, r.budget_max,
         r.priorities, r.note, r.visibility,
         r.created_at, r.closes_at, r.closed_at,
         coalesce(r.owner_id = auth.uid(), false)
  from public.requests r
  where r.share_id = link_id
    and (
      r.owner_id = auth.uid()
      or (
        r.visibility in ('public', 'link')
        and r.hidden_at is null
        and coalesce(r.closed_at, r.closes_at) > now() - interval '30 days'
      )
    );
$$;

create or replace function public.join_community(link_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  found_id uuid;
begin
  if me is null then return null; end if;

  select c.id into found_id
  from public.communities c
  join public.requests r on r.id = c.request_id
  where r.share_id = link_id
    and r.hidden_at is null
    and (
      exists (select 1 from public.community_members m where m.community_id = c.id and m.user_id = me)
      or (r.visibility in ('public', 'link') and r.closed_at is null and r.closes_at > now())
    );

  if found_id is not null then
    insert into public.community_members (community_id, user_id)
    values (found_id, me)
    on conflict (community_id, user_id) do nothing;
  end if;
  return found_id;
end;
$$;

create or replace function public.my_communities()
returns table (
  community_id uuid, role text, muted boolean, share_id uuid,
  product text, category text, variant text, variant_unsure boolean,
  budget_mode text, budget_min integer, budget_max integer,
  priorities text[], note text, visibility text,
  created_at timestamptz, closes_at timestamptz, closed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, m.role, m.muted, r.share_id,
         r.product, r.category, r.variant, r.variant_unsure,
         r.budget_mode, r.budget_min, r.budget_max,
         r.priorities, r.note, r.visibility,
         r.created_at, r.closes_at, r.closed_at
  from public.community_members m
  join public.communities c on c.id = m.community_id
  join public.requests r on r.id = c.request_id
  where m.user_id = (select auth.uid()) and r.hidden_at is null
  order by r.created_at desc;
$$;

create or replace function public.edit_message(message_id uuid, new_body text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  review uuid;
begin
  select m.experience_id into review
  from public.messages m
  where m.id = message_id and m.author_id = auth.uid() and m.deleted_at is null and m.hidden_at is null
    and private.is_member(m.community_id) and private.is_open(m.community_id);
  if not found then return false; end if;

  if review is null then
    update public.messages m set body = new_body, edited_at = now() where m.id = message_id;
  else
    update public.experiences e set body = new_body, edited_at = now()
    where e.id = review and e.author_id = auth.uid() and e.hidden_at is null;
    if not found then return false; end if;
    -- Tells every community that shows it to load it again.
    update public.messages m set edited_at = now() where m.experience_id = review;
  end if;
  return true;
end;
$$;

create or replace function public.share_review(review uuid, community uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_message uuid;
begin
  if me is null or not private.is_member(share_review.community) or not private.is_open(share_review.community)
    or not exists (
      select 1
      from public.experiences e
      join public.communities c on c.id = share_review.community
      join public.requests r on r.id = c.request_id
      where e.id = share_review.review and e.author_id = me and e.hidden_at is null
        and lower(btrim(e.product)) = lower(btrim(r.product))
    ) then
    raise exception 'This review cannot be shown here' using errcode = 'insufficient_privilege';
  end if;

  insert into public.messages (community_id, author_id, kind, body, experience_id)
  values (share_review.community, me, 'review', '', share_review.review)
  returning id into new_message;
  return new_message;
end;
$$;

create or replace function public.set_helpful(review uuid, helpful boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.messages m
    join public.experiences e on e.id = m.experience_id
    where e.id = review and e.author_id is distinct from auth.uid()
      and e.hidden_at is null and m.hidden_at is null and private.is_member(m.community_id)
  ) then
    return false;
  end if;

  if helpful then
    insert into public.helpful_votes (experience_id, voter_id) values (review, auth.uid())
    on conflict (experience_id, voter_id) do nothing;
  else
    delete from public.helpful_votes v where v.experience_id = review and v.voter_id = auth.uid();
  end if;
  return true;
end;
$$;

create or replace function public.community_reviews(community uuid)
returns table (
  id uuid, author_id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer, marked_helpful boolean, author_xp integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.author_id, e.product, e.variant, e.usage, e.rating, e.features, e.body,
         e.created_at, e.edited_at, private.xp_of(e.id),
         exists (select 1 from public.helpful_votes v where v.experience_id = e.id and v.voter_id = auth.uid()),
         (select coalesce(sum(private.xp_of(o.id)), 0)::integer
          from public.experiences o where o.author_id = e.author_id and o.hidden_at is null)
  from public.messages m
  join public.experiences e on e.id = m.experience_id
  where m.community_id = community and m.hidden_at is null and e.hidden_at is null
    and private.is_member(community);
$$;

create or replace function public.my_reviews()
returns table (
  id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.product, e.variant, e.usage, e.rating, e.features, e.body,
         e.created_at, e.edited_at, private.xp_of(e.id)
  from public.experiences e
  where e.author_id = (select auth.uid()) and e.hidden_at is null
  order by e.created_at desc;
$$;

-- ---- reactions ----

-- Sets your reaction, or takes it back with an empty one. Only while the community is open.
create function public.set_reaction(message uuid, new_emoji text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  place uuid;
begin
  select m.community_id into place
  from public.messages m
  where m.id = set_reaction.message and m.deleted_at is null and m.hidden_at is null
    and private.is_member(m.community_id) and private.is_open(m.community_id);
  if not found then return false; end if;

  insert into public.message_reactions (message_id, user_id, community_id, emoji)
  values (set_reaction.message, auth.uid(), place, set_reaction.new_emoji)
  on conflict (message_id, user_id) do update set emoji = excluded.emoji;
  return true;
end;
$$;

-- ---- reporting ----

-- Reports a message, or the whole community when no message is given. Reporting twice changes nothing.
create function public.send_report(community uuid, message uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target record;
begin
  if me is null or not private.is_member(send_report.community) then return false; end if;

  if send_report.message is null then
    select r.owner_id as about, null::uuid as experience,
           concat_ws(E'\n', r.product, r.variant, array_to_string(r.priorities, ', '), r.note) as content
    into target
    from public.communities c join public.requests r on r.id = c.request_id
    where c.id = send_report.community and r.owner_id <> me;
  else
    select m.author_id as about, m.experience_id as experience,
           concat_ws(E'\n', coalesce(e.body, m.body), nullif(e.features, ''), m.link_url, m.price_text) as content
    into target
    from public.messages m left join public.experiences e on e.id = m.experience_id
    where m.id = send_report.message and m.community_id = send_report.community
      and m.author_id is distinct from me and m.deleted_at is null and m.hidden_at is null;
  end if;
  if not found then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended('report ' || me::text, 0));
  if (select count(*) from public.reports p
      where p.reporter_id = me and p.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Too many reports in one day' using errcode = 'VZ003';
  end if;

  insert into public.reports (kind, reporter_id, about_id, community_id, message_id, experience_id, content)
  values (case when send_report.message is null then 'community' else 'message' end,
          me, target.about, send_report.community, send_report.message, target.experience, target.content)
  on conflict do nothing;
  return true;
end;
$$;

-- ---- moderating ----

-- What is waiting, most reported first.
create view private.open_reports as
select p.id as report_id, p.kind, p.content,
       case when p.message_id is null and p.kind = 'message' then 'the message is gone'
            when p.community_id is null then 'the community is gone'
            when p.experience_id is not null then 'a review' else '' end as remark,
       (select count(*) from public.reports o
        where o.kind = p.kind and o.state = 'open'
          and case when p.kind = 'message' then o.message_id = p.message_id
                   else o.community_id = p.community_id end) as times_reported,
       r.product as about_product, a.public_name as written_by, p.created_at as reported_at
from public.reports p
left join public.communities c on c.id = p.community_id
left join public.requests r on r.id = c.request_id
left join public.profiles a on a.id = p.about_id
where p.state = 'open'
order by times_reported desc, p.created_at;

create function private.moderate(report uuid, action text, note text default '', moderator uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.reports;
  moment timestamptz := case when moderate.action = 'hide' then now() end;
begin
  if moderate.action not in ('hide', 'show', 'dismiss') then
    raise exception 'Use hide, show or dismiss';
  end if;
  select * into p from public.reports x where x.id = moderate.report for update;
  if not found then return 'There is no such report.'; end if;

  if moderate.action in ('hide', 'show') then
    if p.kind = 'community' then
      update public.requests r set hidden_at = moment
      from public.communities c where c.id = p.community_id and r.id = c.request_id;
    else
      update public.messages m set hidden_at = moment where m.id = p.message_id;
      -- A review goes everywhere it is shown, and cannot be used again.
      update public.experiences e set hidden_at = moment where e.id = p.experience_id;
    end if;
  end if;

  -- The same decision answers everyone who reported the same thing.
  update public.reports o
  set state = case moderate.action when 'hide' then 'hidden' else 'dismissed' end
  where o.id = p.id
     or (o.kind = p.kind and (
          (p.kind = 'message' and o.message_id = p.message_id)
          or (p.kind = 'community' and o.community_id = p.community_id)));

  insert into public.moderation_log (report_id, moderator_id, action, note)
  values (p.id, moderate.moderator, moderate.action, coalesce(moderate.note, ''));
  return case moderate.action
    when 'hide' then 'Hidden.' when 'show' then 'Visible again.' else 'Dismissed. It stays visible.' end;
end;
$$;

revoke all on private.open_reports from public, anon, authenticated;
revoke all on function private.moderate(uuid, text, text, uuid) from public, anon, authenticated;

-- The same two things for the moderators in the app, for when there is a page for them.
create function private.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.moderators m where m.user_id = (select auth.uid()));
$$;

create function public.list_reports()
returns table (
  report_id uuid, kind text, content text, remark text, times_reported bigint,
  about_product text, written_by text, reported_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.report_id, o.kind, o.content, o.remark, o.times_reported,
         o.about_product, o.written_by, o.reported_at
  from private.open_reports o
  where private.is_moderator();
$$;

create function public.moderate_report(report uuid, action text, note text default '')
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_moderator() then
    raise exception 'Only for moderators' using errcode = 'insufficient_privilege';
  end if;
  return private.moderate(moderate_report.report, moderate_report.action, moderate_report.note, auth.uid());
end;
$$;

revoke all on function private.is_moderator() from public, anon, authenticated;
revoke all on function
  public.set_reaction(uuid, text), public.send_report(uuid, uuid),
  public.list_reports(), public.moderate_report(uuid, text, text)
  from public, anon, authenticated;
grant execute on function
  public.set_reaction(uuid, text), public.send_report(uuid, uuid),
  public.list_reports(), public.moderate_report(uuid, text, text)
  to authenticated;

alter publication supabase_realtime add table public.message_reactions;

commit;
