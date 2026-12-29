-- VEYZO: owners say who should not buy it. Run after 20261229230000_reports_page.sql.
-- Only their own words are shown. They do not change the verdict, and the AI does not write or read them.

begin;

alter table public.experiences add column not_for text not null default '' check (char_length(not_for) <= 120);

-- ---- the review form has one more box ----

drop function public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean);
create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null, options uuid[] default '{}', incentive boolean default null,
  publish boolean default false, device_model text default null, problem text default '', remind boolean default false,
  not_for text default ''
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
                                  published_at, sent_from, problem, remind, not_for)
  values (me, about.product, about.entity_id, coalesce(post_review.variant, ''), post_review.used_for,
          post_review.rating, coalesce(post_review.features, ''), post_review.body, post_review.incentive,
          case when post_review.publish then now() end,
          case when about.category = 'Phone' then private.phone_of(post_review.device_model, about.product) end,
          btrim(coalesce(post_review.problem, '')), coalesce(post_review.remind, false),
          btrim(regexp_replace(coalesce(post_review.not_for, ''), '\s+', ' ', 'g')))
  returning id into new_review;

  -- Whoever asks for reminders again wants them again.
  if post_review.remind then
    insert into public.preferences as f (user_id, checkin_emails) values (me, true)
    on conflict (user_id) do update set checkin_emails = true;
  end if;

  insert into public.experience_tags (experience_id, option_id) select new_review, unnest(chosen);

  insert into public.messages (community_id, author_id, kind, body, experience_id,
                               link_url, price_text, seen_text, photo_path)
  values (post_review.community, me, 'review', '', new_review,
          post_review.link_url, post_review.price_text, post_review.seen_text, post_review.photo_path)
  returning id into new_message;
  return new_message;
end;
$$;

-- ---- shown with the review ----

drop function public.my_reviews();
create function public.my_reviews()
returns table (
  id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer, tags jsonb, incentive boolean,
  published boolean, rating_now integer, checkins jsonb, sent_from text, not_for text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.product, e.variant, e.usage, e.rating, e.features, e.body,
         e.created_at, e.edited_at, private.xp_of(e.id), private.tags_of(e.id), e.incentive,
         e.published_at is not null, private.rating_now(e.id, e.rating), private.checkins_of(e.id), e.sent_from,
         e.not_for
  from public.experiences e
  where e.author_id = (select auth.uid()) and e.hidden_at is null
  order by e.created_at desc;
$$;

drop function public.community_reviews(uuid);
create function public.community_reviews(community uuid)
returns table (
  id uuid, author_id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer, marked_helpful boolean, author_xp integer,
  tags jsonb, incentive boolean, rating_now integer, checkins jsonb, sent_from text, not_for text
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
         private.tags_of(e.id), e.incentive, private.rating_now(e.id, e.rating), private.checkins_of(e.id), e.sent_from,
         e.not_for
  from public.messages m
  join public.experiences e on e.id = m.experience_id
  where m.community_id = community and m.hidden_at is null and e.hidden_at is null
    and private.is_member(community);
$$;

drop function public.find_reviews(text, text, text);
create function public.find_reviews(search text default '', in_category text default null, used_for text default null)
returns table (
  id uuid, written_by text, mine boolean, product text, category text, variant text, usage text, rating integer,
  features text, body text, created_at timestamptz, xp integer, tags jsonb, incentive boolean,
  checkins jsonb, sent_from text, owners_again integer, owners_asked integer, not_for text
)
language sql
stable
security definer
set search_path = ''
as $$
  with latest as (
    select distinct on (e.entity_id, e.author_id) e.entity_id, c.again
    from public.experience_checkins c join public.experiences e on e.id = c.experience_id
    where c.after_months >= 6 and e.published_at is not null and e.hidden_at is null and e.author_id is not null
      and e.incentive is not true
    order by e.entity_id, e.author_id, c.created_at desc
  ), owners as (
    select l.entity_id, count(*) filter (where l.again)::integer as again, count(*)::integer as asked
    from latest l group by l.entity_id
  )
  select e.id,
         case when f.show_name and btrim(d.full_name) <> ''
              then split_part(btrim(d.full_name), ' ', 1)
              else p.public_name end,
         e.author_id = auth.uid(), e.product, n.category, e.variant, e.usage, e.rating,
         e.features, e.body, e.created_at, private.xp_of(e.id), private.tags_of(e.id), e.incentive,
         private.checkins_of(e.id), e.sent_from, coalesce(o.again, 0), coalesce(o.asked, 0), e.not_for
  from public.experiences e
  join public.entities n on n.id = e.entity_id
  join public.profiles p on p.id = e.author_id
  left join public.profile_details d on d.user_id = e.author_id
  left join public.preferences f on f.user_id = e.author_id
  left join owners o on o.entity_id = e.entity_id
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

-- ---- and under the verdict: avoid holds the newest five, from the reviews that count ----

create or replace function private.verdict_of(community uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'verdict', case when count(v.rating) < 2 then 'INSUFFICIENT EVIDENCE'
                    when avg(v.rating) >= 4 then 'RECOMMEND'
                    when avg(v.rating) <= 2 then 'NOT RECOMMENDED'
                    else 'CONSIDER' end,
    'count', count(*),
    'elsewhere', count(*) filter (where not v.here),
    'confidence', case when count(*) < 5 then 'low' when count(*) < 15 then 'medium' else 'high' end,
    'avoid', (
      select coalesce(jsonb_agg(w.not_for order by w.created_at desc), '[]')
      from (
        select * from (
          select distinct on (lower(e.not_for)) e.not_for, x.created_at
          from private.evidence_of(verdict_of.community) x join public.experiences e on e.id = x.id
          where e.not_for <> ''
          order by lower(e.not_for), x.created_at desc
        ) once
        order by once.created_at desc limit 5
      ) w))
  from private.evidence_of(verdict_of.community) v;
$$;

-- ---- a report copies it too ----

create or replace function private.later_words(review uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(concat_ws(E'\n',
    (select 'Problem: ' || e.problem from public.experiences e where e.id = later_words.review and e.problem <> ''),
    (select 'Don''t buy if: ' || e.not_for from public.experiences e where e.id = later_words.review and e.not_for <> ''),
    (select string_agg('Check-in: ' || c.problems, E'\n' order by c.due)
     from public.experience_checkins c where c.experience_id = later_words.review and c.problems <> '')), '');
$$;

revoke all on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean, text),
  public.my_reviews(), public.community_reviews(uuid), public.find_reviews(text, text, text)
  from public, anon, authenticated;
grant execute on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean, text),
  public.my_reviews(), public.community_reviews(uuid), public.find_reviews(text, text, text)
  to authenticated;

commit;
