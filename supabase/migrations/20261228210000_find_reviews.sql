-- VEYZO: finding reviews by product and by what they were used for.
-- Run after 20261228200000_products_and_classification.sql.
--
-- A review stays in its community until its writer lets everyone find it. They can take that back at any time.

begin;

alter table public.experiences add column published_at timestamptz(3);
create index experiences_published on public.experiences (published_at desc) where published_at is not null;

-- ---- letting others find it ----

drop function public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean);
create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null, options uuid[] default '{}', incentive boolean default null,
  publish boolean default false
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

  insert into public.experiences (author_id, product, entity_id, variant, usage, rating, features, body, incentive,
                                  published_at)
  values (me, about.product, about.entity_id, coalesce(post_review.variant, ''), post_review.used_for,
          post_review.rating, coalesce(post_review.features, ''), post_review.body, post_review.incentive,
          case when post_review.publish then now() end)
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

create function public.set_published(review uuid, publish boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.experiences e
  set published_at = case when set_published.publish then coalesce(e.published_at, now()) end
  where e.id = set_published.review and e.author_id = auth.uid() and e.hidden_at is null;
  return found;
end;
$$;

-- Someone who deletes the last message with a review wants it gone: then nobody finds it any more.
-- (A community that is deleted by its owner does not touch the reviews of others.)
create function private.unpublish_deleted_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.experiences e set published_at = null
  where e.id = old.experience_id
    and not exists (select 1 from public.messages m where m.experience_id = e.id);
  return null;
end;
$$;

create trigger unpublish_deleted_review
  after update of experience_id on public.messages
  for each row when (old.experience_id is not null and new.experience_id is null)
  execute function private.unpublish_deleted_review();

drop function public.my_reviews();
create function public.my_reviews()
returns table (
  id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer, tags jsonb, incentive boolean,
  published boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.product, e.variant, e.usage, e.rating, e.features, e.body,
         e.created_at, e.edited_at, private.xp_of(e.id), private.tags_of(e.id), e.incentive,
         e.published_at is not null
  from public.experiences e
  where e.author_id = (select auth.uid()) and e.hidden_at is null
  order by e.created_at desc;
$$;

-- ---- finding ----

-- Published reviews, newest first. Every word of the search has to be in the name of the product.
-- Without an author there is nobody left who agreed, so those are not found.
create function public.find_reviews(search text default '', in_category text default null, used_for text default null)
returns table (
  id uuid, written_by text, mine boolean, product text, category text, variant text, usage text, rating integer,
  features text, body text, created_at timestamptz, xp integer, tags jsonb, incentive boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id,
         case when f.show_name and btrim(d.full_name) <> ''
              then split_part(btrim(d.full_name), ' ', 1)
              else p.public_name end,
         e.author_id = auth.uid(), e.product, n.category, e.variant, e.usage, e.rating,
         e.features, e.body, e.created_at, private.xp_of(e.id), private.tags_of(e.id), e.incentive
  from public.experiences e
  join public.entities n on n.id = e.entity_id
  join public.profiles p on p.id = e.author_id
  left join public.profile_details d on d.user_id = e.author_id
  left join public.preferences f on f.user_id = e.author_id
  where auth.uid() is not null
    and e.published_at is not null and e.hidden_at is null
    and not exists (
      select 1 from regexp_split_to_table(lower(coalesce(find_reviews.search, '')), '[\s_-]+') word
      where strpos(n.key, word) = 0
    )
    and (find_reviews.in_category is null or n.category = find_reviews.in_category)
    and (find_reviews.used_for is null or exists (
      select 1
      from public.experience_tags x join public.classification_options o on o.id = x.option_id
      where x.experience_id = e.id and o.layer = 'purpose' and lower(o.name) = lower(find_reviews.used_for)
    ))
  order by e.published_at desc
  limit 100;
$$;

-- ---- reporting a published review, also without being in its community ----

alter table public.reports drop constraint reports_kind_check;
alter table public.reports add constraint reports_kind_check check (kind in ('message', 'community', 'review'));
create unique index reports_review_once on public.reports (reporter_id, experience_id) where kind = 'review';

create function public.report_review(review uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target record;
begin
  select e.author_id, concat_ws(E'\n', e.body, nullif(e.features, '')) as content into target
  from public.experiences e
  where e.id = report_review.review and e.published_at is not null and e.hidden_at is null and e.author_id <> me;
  if not found then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended('report ' || me::text, 0));
  if (select count(*) from public.reports p
      where p.reporter_id = me and p.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Too many reports in one day' using errcode = 'VZ003';
  end if;

  insert into public.reports (kind, reporter_id, about_id, experience_id, content)
  values ('review', me, target.author_id, report_review.review, target.content)
  on conflict do nothing;
  return true;
end;
$$;

create or replace view private.open_reports as
select p.id as report_id, p.kind, p.content,
      case when p.kind = 'review' then 'a published review'
            when p.message_id is null and p.kind = 'message' then 'the message is gone'
            when p.community_id is null then 'the community is gone'
            when p.experience_id is not null then 'a review' else '' end as remark,
       (select count(*) from public.reports o
        where o.kind = p.kind and o.state = 'open'
          and case when p.kind = 'message' then o.message_id = p.message_id
                   when p.kind = 'review' then o.experience_id = p.experience_id
                   else o.community_id = p.community_id end) as times_reported,
       coalesce(r.product, e.product) as about_product, a.public_name as written_by, p.created_at as reported_at
from public.reports p
left join public.communities c on c.id = p.community_id
left join public.requests r on r.id = c.request_id
left join public.experiences e on e.id = p.experience_id
left join public.profiles a on a.id = p.about_id
where p.state = 'open'
order by times_reported desc, p.created_at;

create or replace function private.moderate(report uuid, action text, note text default '', moderator uuid default null)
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
          or (p.kind = 'review' and o.experience_id = p.experience_id)
          or (p.kind = 'community' and o.community_id = p.community_id)));

  insert into public.moderation_log (report_id, moderator_id, action, note)
  values (p.id, moderate.moderator, moderate.action, coalesce(moderate.note, ''));
  return case moderate.action
    when 'hide' then 'Hidden.' when 'show' then 'Visible again.' else 'Dismissed. It stays visible.' end;
end;
$$;

revoke all on function
  private.unpublish_deleted_review(), public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean),
  public.set_published(uuid, boolean), public.my_reviews(), public.find_reviews(text, text, text), public.report_review(uuid)
  from public, anon, authenticated;
grant execute on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean),
  public.set_published(uuid, boolean), public.my_reviews(), public.find_reviews(text, text, text), public.report_review(uuid)
  to authenticated;

commit;
