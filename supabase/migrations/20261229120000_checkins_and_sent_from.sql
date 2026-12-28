-- VEYZO: owners come back after 1, 6 and 12 months, and a review can say that it was sent from the phone it is about.
-- Run after 20261229090000_delete_reviews_and_one_vote.sql.

begin;

-- ---- check-ins ----

create table public.experience_checkins (
  id uuid primary key default gen_random_uuid(),
  experience_id uuid not null references public.experiences (id) on delete cascade,
  -- Which question this answers, and how many months had really gone by since the review.
  due smallint not null check (due in (1, 6, 12)),
  after_months smallint not null check (after_months >= due),
  happy text check (happy in ('yes', 'mostly', 'no')),
  again boolean not null,
  -- Why they no longer have it. Then nobody asks whether they are happy with it.
  gone text check (gone in ('broke', 'returned', 'sold', 'lost', 'other')),
  problems text not null default '' check (char_length(problems) <= 300),
  created_at timestamptz(3) not null default now(),
  unique (experience_id, due),
  check ((happy is null) = (gone is not null))
);

alter table public.experience_checkins enable row level security;
revoke all on public.experience_checkins from anon, authenticated;

-- [{ after, happy, again, gone, problems }], oldest first
create function private.checkins_of(review uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'after', c.after_months, 'happy', c.happy, 'again', c.again, 'gone', c.gone, 'problems', c.problems)
    order by c.due), '[]')
  from public.experience_checkins c where c.experience_id = checkins_of.review;
$$;

-- What was written in them, for a report.
create function private.later_words(review uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select string_agg('Check-in: ' || c.problems, E'\n' order by c.due)
  from public.experience_checkins c where c.experience_id = later_words.review and c.problems <> '';
$$;

-- The rating with the newest check-in taken into account:
--   would not buy it again: 2 at most       would, but not happy: 3 at most
--   would, and mostly happy: 3 or 4         would, and happy: 4 at least
--   would, but no longer has it: 3 at least
create function private.rating_now(review uuid, given integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when not c.again then least(coalesce(rating_now.given, 2), 2)
                when c.gone is not null then greatest(coalesce(rating_now.given, 3), 3)
                when c.happy = 'no' then least(coalesce(rating_now.given, 3), 3)
                when c.happy = 'mostly' then least(greatest(coalesce(rating_now.given, 3), 3), 4)
                else greatest(coalesce(rating_now.given, 4), 4) end
    from public.experience_checkins c
    where c.experience_id = rating_now.review
    order by c.due desc limit 1), rating_now.given);
$$;

-- 1, 6 or 12 when the writer can be asked now, otherwise nothing. Somebody who comes late gets only the latest
-- question, and only the newest review of a product is asked about.
create function private.checkin_due(review uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select max(d.months)
  from public.experiences e
  cross join (values (1), (6), (12)) as d (months)
  where e.id = checkin_due.review and e.author_id is not null and e.hidden_at is null
    and e.created_at + make_interval(months => d.months) <= now()
    and not exists (
      select 1 from public.experience_checkins c
      where c.experience_id = e.id and (c.due >= d.months or c.gone is not null)
    )
    and not exists (
      select 1 from public.experiences n
      where n.author_id = e.author_id and n.entity_id = e.entity_id and n.hidden_at is null and n.created_at > e.created_at
    );
$$;

create function public.due_checkins()
returns table (id uuid, product text, due integer)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.product, d.due
  from public.experiences e
  cross join lateral (select private.checkin_due(e.id) as due) d
  where e.author_id = auth.uid() and d.due is not null
  order by e.created_at;
$$;

-- False when there is nothing to answer. An answer stays as it is: there is no way to change it.
create function public.check_in(review uuid, again boolean, happy text default null, gone text default null, problems text default '')
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  written timestamptz;
  asked integer;
begin
  select e.created_at into written from public.experiences e
  where e.id = check_in.review and e.author_id = auth.uid()
  for update;
  if not found then return false; end if;
  asked := private.checkin_due(check_in.review);
  if asked is null then return false; end if;

  insert into public.experience_checkins (experience_id, due, after_months, happy, again, gone, problems)
  values (check_in.review, asked,
          greatest(asked, extract(year from age(now(), written)) * 12 + extract(month from age(now(), written))),
          check_in.happy, check_in.again, check_in.gone, btrim(coalesce(check_in.problems, '')));
  return true;
end;
$$;

-- ---- sent from this phone ----

-- What browsers call a phone. % stands for the letters of a region. To add a phone, add a row:
--   insert into public.phone_models values ('SM-A576%', 'Samsung Galaxy A57');
-- Phones that already give their own name, like the Pixels, need no row.
create table public.phone_models (
  model text primary key check (char_length(model) between 3 and 80),
  name text not null check (char_length(btrim(name)) between 1 and 120)
);
alter table public.phone_models enable row level security;
revoke all on public.phone_models from anon, authenticated;

insert into public.phone_models (model, name) values
  ('SM-A566%', 'Samsung Galaxy A56'),
  ('SM-A366%', 'Samsung Galaxy A36'),
  ('SM-A266%', 'Samsung Galaxy A26'),
  ('A059', 'Nothing Phone (3a)'),
  ('A059P', 'Nothing Phone (3a) Pro'),
  ('A001T', 'Nothing Phone (3a) Lite'),
  ('A001', 'CMF Phone 2 Pro');

-- "Samsung Galaxy A56 5G", "Galaxy A56" and "samsung a56" are one phone; "A56 Pro" is another.
create function private.phone_key(name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(regexp_replace(regexp_replace(
    lower(phone_key.name), '[^a-z0-9]+', '', 'g'), '^(samsung|google)?(galaxy)?|phone|bynothing', '', 'g'), '5g$', '');
$$;

-- The name of the phone when the browser's model is the product, otherwise nothing. A browser can be made to lie:
-- this is a sign, not proof.
create function private.phone_of(model text, product text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when char_length(btrim(phone_of.model)) not between 3 and 80 then null
    when private.phone_key(phone_of.product) = '' then null
    when private.phone_key(phone_of.model) = private.phone_key(phone_of.product) then btrim(phone_of.product)
    else (select p.name from public.phone_models p
          where btrim(phone_of.model) like p.model and private.phone_key(p.name) = private.phone_key(phone_of.product)
          limit 1) end;
$$;

-- For the form: is this the phone the community is about?
create function public.phone_match(community uuid, device_model text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select private.phone_of(phone_match.device_model, r.product)
  from public.communities c join public.requests r on r.id = c.request_id
  where c.id = phone_match.community and r.category = 'Phone' and private.is_member(c.id);
$$;

-- The name of the phone, never what the browser sent.
alter table public.experiences add column sent_from text check (char_length(sent_from) <= 120);

drop function public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean);
create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null, options uuid[] default '{}', incentive boolean default null,
  publish boolean default false, device_model text default null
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
                                  published_at, sent_from)
  values (me, about.product, about.entity_id, coalesce(post_review.variant, ''), post_review.used_for,
          post_review.rating, coalesce(post_review.features, ''), post_review.body, post_review.incentive,
          case when post_review.publish then now() end,
          case when about.category = 'Phone' then private.phone_of(post_review.device_model, about.product) end)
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

-- ---- reading ----

drop function public.my_reviews();
create function public.my_reviews()
returns table (
  id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer, tags jsonb, incentive boolean,
  published boolean, rating_now integer, checkins jsonb, sent_from text
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.product, e.variant, e.usage, e.rating, e.features, e.body,
         e.created_at, e.edited_at, private.xp_of(e.id), private.tags_of(e.id), e.incentive,
         e.published_at is not null, private.rating_now(e.id, e.rating), private.checkins_of(e.id), e.sent_from
  from public.experiences e
  where e.author_id = (select auth.uid()) and e.hidden_at is null
  order by e.created_at desc;
$$;

drop function public.community_reviews(uuid);
create function public.community_reviews(community uuid)
returns table (
  id uuid, author_id uuid, product text, variant text, usage text, rating integer, features text, body text,
  created_at timestamptz, edited_at timestamptz, xp integer, marked_helpful boolean, author_xp integer,
  tags jsonb, incentive boolean, rating_now integer, checkins jsonb, sent_from text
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
         private.tags_of(e.id), e.incentive, private.rating_now(e.id, e.rating), private.checkins_of(e.id), e.sent_from
  from public.messages m
  join public.experiences e on e.id = m.experience_id
  where m.community_id = community and m.hidden_at is null and e.hidden_at is null
    and private.is_member(community);
$$;

-- owners_asked: how many owners of this product answered after 6 months or more, one answer each, the newest.
-- owners_again: how many of them would buy it again. Paid and private reviews are left out.
drop function public.find_reviews(text, text, text);
create function public.find_reviews(search text default '', in_category text default null, used_for text default null)
returns table (
  id uuid, written_by text, mine boolean, product text, category text, variant text, usage text, rating integer,
  features text, body text, created_at timestamptz, xp integer, tags jsonb, incentive boolean,
  checkins jsonb, sent_from text, owners_again integer, owners_asked integer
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
         private.checkins_of(e.id), e.sent_from, coalesce(o.again, 0), coalesce(o.asked, 0)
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

-- ---- what counts ----

-- As before, with the rating of today. given: the one in the review. later: what the check-ins say, for the AI.
-- A first impression counts once its writer has checked in: by then they have had it for a month.
drop function private.evidence_of(uuid);
create function private.evidence_of(community uuid)
returns table (
  id uuid, here boolean, variant text, usage text, rating integer, given integer, features text, body text,
  tags jsonb, later jsonb, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, v.here, v.variant, v.usage, v.rating, v.given, v.features, v.body, private.tags_of(v.id), v.later, v.created_at
  from (
    select distinct on (coalesce(e.author_id, e.id))
           e.id, s.here, e.variant, e.usage, t.rating, e.rating as given, e.features, e.body, t.later, e.created_at
    from public.experiences e
    join public.communities c on c.id = evidence_of.community
    join public.requests r on r.id = c.request_id
    cross join lateral (
      select exists (
        select 1 from public.messages m
        where m.community_id = c.id and m.experience_id = e.id and m.hidden_at is null
      ) as here
    ) s
    cross join lateral (select private.rating_now(e.id, e.rating) as rating, private.checkins_of(e.id) as later) t
    where e.entity_id = r.entity_id and e.hidden_at is null
      and (s.here or (e.published_at is not null and e.author_id is not null))
      and e.incentive is not true
      and (e.usage not in ('One day (first impression)', 'Less than a week') or t.later <> '[]')
      and char_length(e.body) >= 40
    order by coalesce(e.author_id, e.id), s.here desc, (t.rating is not null) desc, e.created_at desc
  ) v
  order by v.here desc, v.created_at desc
  limit 60;
$$;

drop function private.public_evidence();
create function private.public_evidence()
returns table (
  entity_id uuid, id uuid, product text, usage text, rating integer, given integer, body text, xp integer,
  after integer, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (e.entity_id, e.author_id)
         e.entity_id, e.id, e.product, e.usage, t.rating, e.rating, e.body, private.xp_of(e.id), t.after, e.created_at
  from public.experiences e
  cross join lateral (
    select private.rating_now(e.id, e.rating) as rating,
           (select max(c.after_months)::integer from public.experience_checkins c where c.experience_id = e.id) as after
  ) t
  where e.published_at is not null and e.hidden_at is null and e.author_id is not null
    and e.incentive is not true and t.rating is not null
    and (e.usage not in ('One day (first impression)', 'Less than a week') or t.after is not null)
    and char_length(e.body) >= 40
  order by e.entity_id, e.author_id, e.created_at desc;
$$;

create or replace function public.compare_products(first uuid, second uuid, used_for text default null)
returns table (
  id uuid, name text, category text,
  rating numeric, reviews bigint, use_rating numeric, use_reviews bigint, long_rating numeric, long_reviews bigint,
  best text, best_rating integer, worst text, worst_rating integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with v as (
    select e.*,
           e.usage in ('6 to 12 months', 'More than a year') or e.after >= 6 as long,
           exists (
             select 1
             from public.experience_tags x join public.classification_options o on o.id = x.option_id
             where x.experience_id = e.id and o.layer = 'purpose' and lower(o.name) = lower(compare_products.used_for)
           ) as fits
    from private.public_evidence() e
    where auth.uid() is not null and e.entity_id in (compare_products.first, compare_products.second)
  )
  select v.entity_id, btrim((array_agg(v.product order by v.created_at desc))[1]), n.category,
         case when count(*) >= 2 then round(avg(v.rating), 1) end, count(*),
         case when count(*) filter (where v.fits) >= 2 then round(avg(v.rating) filter (where v.fits), 1) end,
         count(*) filter (where v.fits),
         case when count(*) filter (where v.long) >= 2 then round(avg(v.rating) filter (where v.long), 1) end,
         count(*) filter (where v.long),
         -- The words belong to the rating that was given with them.
         left((array_agg(v.body order by v.given desc, v.xp desc, v.created_at desc) filter (where v.given is not null))[1], 240),
         max(v.given),
         -- With one review there is no other owner to set against it.
         case when count(v.given) >= 2 then
           left((array_agg(v.body order by v.given, v.xp, v.created_at) filter (where v.given is not null))[1], 240) end,
         case when count(v.given) >= 2 then min(v.given) end
  from v
  join public.entities n on n.id = v.entity_id
  group by v.entity_id, n.category;
$$;

-- ---- a report also copies what was written in the check-ins ----

create or replace function public.report_review(review uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target record;
begin
  select e.author_id, concat_ws(E'\n', e.body, nullif(e.features, ''), private.later_words(e.id)) as content into target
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

create or replace function public.send_report(community uuid, message uuid default null)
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
           concat_ws(E'\n', coalesce(e.body, m.body), nullif(e.features, ''), private.later_words(e.id), m.link_url, m.price_text,
                     'Photo: ' || m.photo_path) as content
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

revoke all on function
  private.checkins_of(uuid), private.later_words(uuid), private.rating_now(uuid, integer), private.checkin_due(uuid),
  private.phone_key(text), private.phone_of(text, text), private.evidence_of(uuid), private.public_evidence(),
  public.due_checkins(), public.check_in(uuid, boolean, text, text, text), public.phone_match(uuid, text),
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text),
  public.my_reviews(), public.community_reviews(uuid), public.find_reviews(text, text, text)
  from public, anon, authenticated;
grant execute on function
  public.due_checkins(), public.check_in(uuid, boolean, text, text, text), public.phone_match(uuid, text),
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text),
  public.my_reviews(), public.community_reviews(uuid), public.find_reviews(text, text, text)
  to authenticated;

commit;
