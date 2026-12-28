-- VEYZO: first-hand reviews in real communities, and helpful votes.
-- Run after 20261228150000_communities_and_messages.sql.

begin;

-- What someone lived through with a product. It belongs to the writer, not to one community:
-- a message of the kind "review" shows it in a community, and the same review can be shown in several.
create table public.experiences (
  id uuid primary key default gen_random_uuid(),
  -- Empty after the writer deleted their account.
  author_id uuid references public.profiles (id) on delete set null,
  product text not null check (char_length(btrim(product)) between 1 and 120),
  variant text not null default '' check (char_length(variant) <= 80),
  usage text not null check (usage in (
    'One day (first impression)', 'Less than a week', '1 to 4 weeks',
    '1 to 6 months', '6 to 12 months', 'More than a year')),
  rating integer check (rating between 1 and 5),
  features text not null default '' check (char_length(features) <= 200),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz(3) not null default now(),
  edited_at timestamptz(3)
);

create index experiences_author on public.experiences (author_id);

create table public.helpful_votes (
  experience_id uuid not null references public.experiences (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz(3) not null default now(),
  primary key (experience_id, voter_id)
);

create index helpful_votes_voter on public.helpful_votes (voter_id);

-- Nobody reads or writes these two tables directly: the functions below decide what each person gets.
alter table public.experiences enable row level security;
alter table public.helpful_votes enable row level security;
revoke all on public.experiences, public.helpful_votes from anon, authenticated;

-- A message is now either words of its own, or a review.
alter table public.messages add column experience_id uuid references public.experiences (id);
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('question', 'reply', 'suggestion', 'review'));
alter table public.messages drop constraint messages_check;
alter table public.messages add constraint messages_check check (
  case
    when deleted_at is not null then body = '' and experience_id is null
    when kind = 'review' then body = '' and experience_id is not null
    else experience_id is null and char_length(btrim(body)) between 1 and 2000
  end
);

-- The same review can stand in a community only once.
create unique index messages_one_review on public.messages (community_id, experience_id)
  where experience_id is not null;
create index messages_experience on public.messages (experience_id) where experience_id is not null;

-- ---- the two functions for messages, now aware of reviews ----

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
  where m.id = message_id and m.author_id = auth.uid() and m.deleted_at is null
    and private.is_member(m.community_id) and private.is_open(m.community_id);
  if not found then return false; end if;

  if review is null then
    update public.messages m set body = new_body, edited_at = now() where m.id = message_id;
  else
    update public.experiences e set body = new_body, edited_at = now()
    where e.id = review and e.author_id = auth.uid();
    -- Tells every community that shows it to load it again.
    update public.messages m set edited_at = now() where m.experience_id = review;
  end if;
  return true;
end;
$$;

-- Deleting a review here takes it out of this community. The review itself stays with its writer.
create or replace function public.delete_message(message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages m
  set body = '', reply_to = null, link_url = null, price_text = null, seen_text = null,
      experience_id = null, edited_at = null, deleted_at = now()
  where m.id = message_id and m.author_id = auth.uid() and m.deleted_at is null
    and private.is_member(m.community_id) and private.is_open(m.community_id);
  return found;
end;
$$;

-- ---- writing a review, and using it again ----

-- Writes a review about the product of this community and shows it there. Answers with the message.
create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  about text;
  new_review uuid;
  new_message uuid;
begin
  if me is null or not private.is_member(post_review.community) or not private.is_open(post_review.community) then
    raise exception 'Not a member, or the community is closed' using errcode = 'insufficient_privilege';
  end if;

  select r.product into about
  from public.communities c join public.requests r on r.id = c.request_id
  where c.id = post_review.community;

  if exists (
    select 1 from public.experiences e
    where e.author_id = me and lower(btrim(e.product)) = lower(btrim(about))
      and lower(btrim(e.body)) = lower(btrim(post_review.body))
  ) then
    -- src/lib/liveChat.js turns this code into a message for the member.
    raise exception 'This review was already written' using errcode = 'VZ002';
  end if;

  insert into public.experiences (author_id, product, variant, usage, rating, features, body)
  values (me, about, coalesce(post_review.variant, ''), post_review.used_for, post_review.rating,
          coalesce(post_review.features, ''), post_review.body)
  returning id into new_review;

  insert into public.messages (community_id, author_id, kind, body, experience_id, link_url, price_text, seen_text)
  values (post_review.community, me, 'review', '', new_review,
          post_review.link_url, post_review.price_text, post_review.seen_text)
  returning id into new_message;
  return new_message;
end;
$$;

-- Shows a review you wrote earlier in another community about the same product.
create function public.share_review(review uuid, community uuid)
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
      where e.id = share_review.review and e.author_id = me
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

-- Marks a review helpful, or takes that back. Only for reviews you can read, never your own.
create function public.set_helpful(review uuid, helpful boolean)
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
    where e.id = review and e.author_id is distinct from auth.uid() and private.is_member(m.community_id)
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

-- ---- reading ----

-- XP: 5 for every helpful vote, at most 30 for one review. Worked out here, never stored.
create function private.xp_of(review uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select least(30, 5 * count(*))::integer from public.helpful_votes v where v.experience_id = review;
$$;

revoke all on function private.xp_of(uuid) from public, anon, authenticated;

-- The reviews shown in a community, for its members.
create function public.community_reviews(community uuid)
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
          from public.experiences o where o.author_id = e.author_id)
  from public.messages m
  join public.experiences e on e.id = m.experience_id
  where m.community_id = community and private.is_member(community);
$$;

-- Everything you wrote, for using a review again and for the numbers in your account.
create function public.my_reviews()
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
  where e.author_id = (select auth.uid())
  order by e.created_at desc;
$$;

revoke all on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text),
  public.share_review(uuid, uuid), public.set_helpful(uuid, boolean),
  public.community_reviews(uuid), public.my_reviews()
  from public, anon, authenticated;
grant execute on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text),
  public.share_review(uuid, uuid), public.set_helpful(uuid, boolean),
  public.community_reviews(uuid), public.my_reviews()
  to authenticated;

commit;
