-- VEYZO: product records, classification of reviews, and the "free or paid" disclosure.
-- Run after 20261228190000_delete_account.sql.
--
-- To change the choices in the review form, in the Supabase SQL Editor:
--   add one:     insert into public.classification_options (category, layer, name, position)
--                values ('Phone', 'purpose', 'Navigation', 7);
--   retire one:  update public.classification_options set retired_at = now()
--                where category = 'Phone' and layer = 'purpose' and name = 'Navigation';
-- A choice is never renamed: retire it and add a new one. Older reviews keep the words they were written with.

begin;

-- ---- categories ----

create table public.categories (
  id text primary key check (char_length(btrim(id)) between 1 and 40),
  -- For example Phone belongs to Electronics.
  parent text references public.categories (id),
  position integer not null default 0
);

insert into public.categories (id, parent, position) values
  ('Electronics', null, 1), ('Phone', 'Electronics', 2), ('Laptop', 'Electronics', 3), ('Audio', 'Electronics', 4),
  ('Clothing', null, 5), ('Other', null, 6);

-- A request now takes any category of this table, in place of a fixed list.
alter table public.requests drop constraint requests_category_check;
alter table public.requests add constraint requests_category_fkey
  foreign key (category) references public.categories (id);

-- ---- products ----

-- Spaces, dashes and capitals make no difference: "iPhone 16" and "iphone-16" are one product.
-- A plus sign and a dot do: "S24+" is not "S24". src/lib/format.js has the same rule.
create function private.product_key(name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(lower(regexp_replace(name, '[\s_-]+', '', 'g')), ''), lower(btrim(name)));
$$;

create table public.entities (
  id uuid primary key default gen_random_uuid(),
  category text not null references public.categories (id),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  key text not null unique,
  created_at timestamptz(3) not null default now()
);

-- Finds the product, or adds it.
create function private.entity_for(product text, in_category text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted text := private.product_key(product);
  found_id uuid;
begin
  select e.id into found_id from public.entities e where e.key = wanted;
  if found_id is null then
    insert into public.entities (category, name, key) values (in_category, btrim(product), wanted)
    on conflict (key) do nothing;
    select e.id into found_id from public.entities e where e.key = wanted;
  end if;
  return found_id;
end;
$$;

alter table public.requests add column entity_id uuid references public.entities (id);
alter table public.experiences add column entity_id uuid references public.entities (id);

-- What is there already, oldest first.
do $$
declare
  r record;
begin
  for r in select q.id, q.product, q.category from public.requests q order by q.created_at loop
    update public.requests q set entity_id = private.entity_for(r.product, r.category) where q.id = r.id;
  end loop;
  for r in select x.id, x.product from public.experiences x order by x.created_at loop
    update public.experiences x set entity_id = private.entity_for(r.product, 'Other') where x.id = r.id;
  end loop;
end;
$$;

alter table public.requests alter column entity_id set not null;
alter table public.experiences alter column entity_id set not null;
create index requests_entity on public.requests (entity_id);
create index experiences_entity on public.experiences (entity_id);

create function private.link_request_to_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.entity_id := private.entity_for(new.product, new.category);
  return new;
end;
$$;

create trigger link_request_to_product
  before insert on public.requests
  for each row execute function private.link_request_to_product();

-- ---- classification ----

-- The choices of each category. A category without choices for a layer simply does not ask for it.
create table public.classification_options (
  id uuid primary key default gen_random_uuid(),
  category text not null references public.categories (id),
  layer text not null check (layer in ('purpose', 'intensity', 'context')),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  position integer not null default 0,
  created_at timestamptz(3) not null default now(),
  -- No longer offered, but still shown on the reviews that have it.
  retired_at timestamptz(3)
);

create unique index classification_options_once
  on public.classification_options (category, layer, lower(name)) where retired_at is null;

create function private.keep_option_words()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.category, new.layer, new.name) is distinct from (old.id, old.category, old.layer, old.name) then
    raise exception 'A choice is never renamed: retire it and add a new one';
  end if;
  return new;
end;
$$;

create trigger keep_option_words
  before update on public.classification_options
  for each row execute function private.keep_option_words();

insert into public.classification_options (category, layer, name, position)
select c.category, c.layer, o.name, o.position
from (values
  ('Phone', 'purpose', array['Gaming', 'Photography', 'Work', 'Education', 'Entertainment', 'Everyday use']),
  ('Laptop', 'purpose', array['Gaming', 'Photo and video editing', 'Work', 'Education', 'Entertainment', 'Everyday use']),
  ('Audio', 'purpose', array['Music', 'Calls', 'Gaming', 'Exercise', 'Travel', 'Everyday use']),
  ('Clothing', 'purpose', array['Everyday wear', 'Work', 'Exercise', 'Travel', 'Special occasions']),
  ('Other', 'purpose', array['Work', 'Education', 'Entertainment', 'Everyday use']),
  ('Phone', 'intensity', array['Occasional', 'Regular', 'Intensive']),
  ('Laptop', 'intensity', array['Occasional', 'Regular', 'Intensive']),
  ('Audio', 'intensity', array['Occasional', 'Regular', 'Intensive']),
  ('Clothing', 'intensity', array['Occasional', 'Regular', 'Intensive']),
  ('Other', 'intensity', array['Occasional', 'Regular', 'Intensive']),
  ('Phone', 'context', array['Student', 'Professional', 'Creator', 'Business owner', 'General user']),
  ('Laptop', 'context', array['Student', 'Professional', 'Creator', 'Business owner', 'General user']),
  ('Audio', 'context', array['Student', 'Professional', 'Creator', 'Business owner', 'General user']),
  ('Clothing', 'context', array['Student', 'Professional', 'General user']),
  ('Other', 'context', array['Student', 'Professional', 'Creator', 'Business owner', 'General user'])
) as c (category, layer, names)
cross join lateral unnest(c.names) with ordinality as o (name, position);

create table public.experience_tags (
  experience_id uuid not null references public.experiences (id) on delete cascade,
  option_id uuid not null references public.classification_options (id),
  primary key (experience_id, option_id)
);

create index experience_tags_option on public.experience_tags (option_id);

-- ---- free or paid ----

-- Empty for reviews written before anybody was asked.
alter table public.experiences add column incentive boolean;
-- For product suggestions, which are messages.
alter table public.messages add column incentive boolean not null default false;
grant insert (incentive) on public.messages to authenticated;

-- ---- who may see what ----

alter table public.categories enable row level security;
alter table public.entities enable row level security;
alter table public.classification_options enable row level security;
alter table public.experience_tags enable row level security;
revoke all on public.categories, public.entities, public.classification_options, public.experience_tags
  from anon, authenticated;

-- Products and tags are not readable by themselves: a product name may come from a private request.
grant select on public.categories, public.classification_options to authenticated;

create policy "Members can read categories"
  on public.categories for select to authenticated using (true);

create policy "Members can read the choices on offer"
  on public.classification_options for select to authenticated using (retired_at is null);

-- ---- the review functions, now with products, choices and the disclosure ----

drop function public.post_review(uuid, text, text, text, integer, text, text, text, text, text);

create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null, options uuid[] default '{}', incentive boolean default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  about record;
  chosen uuid[] := array(select distinct o from unnest(coalesce(post_review.options, '{}')) o);
  new_review uuid;
  new_message uuid;
begin
  if me is null or not private.is_member(post_review.community) or not private.is_open(post_review.community) then
    raise exception 'Not a member, or the community is closed' using errcode = 'insufficient_privilege';
  end if;

  if post_review.photo_path is not null
    and not starts_with(post_review.photo_path, post_review.community::text || '/' || me::text || '/') then
    raise exception 'Not your photo' using errcode = 'insufficient_privilege';
  end if;

  select r.product, r.entity_id, r.category into about
  from public.communities c join public.requests r on r.id = c.request_id
  where c.id = post_review.community;

  if exists (
    select 1 from public.experiences e
    where e.author_id = me and e.entity_id = about.entity_id
      and lower(btrim(e.body)) = lower(btrim(post_review.body))
  ) then
    -- src/lib/liveChat.js turns this code into a message for the member.
    raise exception 'This review was already written' using errcode = 'VZ002';
  end if;

  -- Only choices this category offers now, and one intensity at most.
  if (
    select count(*) <> cardinality(chosen) or count(*) filter (where o.layer = 'intensity') > 1
    from public.classification_options o
    where o.id = any (chosen) and o.category = about.category and o.retired_at is null
  ) then
    raise exception 'These choices are not on offer' using errcode = 'VZ005';
  end if;

  insert into public.experiences (author_id, product, entity_id, variant, usage, rating, features, body, incentive)
  values (me, about.product, about.entity_id, coalesce(post_review.variant, ''), post_review.used_for,
          post_review.rating, coalesce(post_review.features, ''), post_review.body, post_review.incentive)
  returning id into new_review;

  insert into public.experience_tags (experience_id, option_id) select new_review, unnest(chosen);

  insert into public.messages (community_id, author_id, kind, body, experience_id,
                               link_url, price_text, seen_text, photo_path)
  values (post_review.community, me, 'review', '', new_review,
          post_review.link_url, post_review.price_text, post_review.seen_text, post_review.photo_path)
  returning id into new_message;
  return new_message;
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
        and e.entity_id = r.entity_id
    ) then
    raise exception 'This review cannot be shown here' using errcode = 'insufficient_privilege';
  end if;

  insert into public.messages (community_id, author_id, kind, body, experience_id)
  values (share_review.community, me, 'review', '', share_review.review)
  returning id into new_message;
  return new_message;
end;
$$;

-- { "purpose": ["Gaming", "Work"], "intensity": ["Regular"], "context": ["Student"] }
create function private.tags_of(review uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(t.layer, t.names), '{}')
  from (
    select o.layer, jsonb_agg(o.name order by o.position, o.name) as names
    from public.experience_tags x join public.classification_options o on o.id = x.option_id
    where x.experience_id = review
    group by o.layer
  ) t;
$$;

-- They answer with more than before, so they are made anew.
drop function public.community_reviews(uuid);
create function public.community_reviews(community uuid)
returns table (
  id uuid, author_id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer, marked_helpful boolean, author_xp integer,
  tags jsonb, incentive boolean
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
          from public.experiences o where o.author_id = e.author_id and o.hidden_at is null),
         private.tags_of(e.id), e.incentive
  from public.messages m
  join public.experiences e on e.id = m.experience_id
  where m.community_id = community and m.hidden_at is null and e.hidden_at is null
    and private.is_member(community);
$$;

drop function public.my_reviews();
create function public.my_reviews()
returns table (
  id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer, tags jsonb, incentive boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.product, e.variant, e.usage, e.rating, e.features, e.body,
         e.created_at, e.edited_at, private.xp_of(e.id), private.tags_of(e.id), e.incentive
  from public.experiences e
  where e.author_id = (select auth.uid()) and e.hidden_at is null
  order by e.created_at desc;
$$;

revoke all on function
  private.product_key(text), private.entity_for(text, text), private.link_request_to_product(),
  private.keep_option_words(), private.tags_of(uuid),
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean),
  public.community_reviews(uuid), public.my_reviews()
  from public, anon, authenticated;
grant execute on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean),
  public.community_reviews(uuid), public.my_reviews()
  to authenticated;

commit;
