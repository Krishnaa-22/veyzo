-- VEYZO: owners say whether something went wrong, what, when it started and what the repair cost them.
-- Run after 20261230090000_review_what_you_own.sql. It changes no verdict, and the AI does not see it.

begin;

-- about: 0 is asked with the review, 1, 6 and 12 with its check-ins. No row: not asked, or skipped.
create table public.experience_faults (
  experience_id uuid not null references public.experiences (id) on delete cascade,
  about smallint not null check (about in (0, 1, 6, 12)),
  wrong boolean not null,
  -- The words for these are in src/lib/faults.js. It also says which parts are offered for which category.
  part text check (part in ('battery', 'screen', 'heat', 'slow', 'sound', 'part', 'wear', 'dead', 'other')),
  started text check (started in ('month', 'half', 'year', 'later')),
  fixed text check (fixed in ('free', 'paid', 'no')),
  created_at timestamptz(3) not null default now(),
  primary key (experience_id, about),
  -- All of it with a problem, none of it without.
  check (num_nonnulls(part, started, fixed) = case when wrong then 3 else 0 end)
);
alter table public.experience_faults enable row level security;
revoke all on public.experience_faults from anon, authenticated;

-- broke: {"wrong": false}, or {"wrong": true, "part": …, "started": …, "fixed": …}, or nothing when it was skipped
create function private.save_fault(review uuid, about integer, broke jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.experience_faults (experience_id, about, wrong, part, started, fixed)
  select save_fault.review, save_fault.about, (save_fault.broke ->> 'wrong')::boolean,
         save_fault.broke ->> 'part', save_fault.broke ->> 'started', save_fault.broke ->> 'fixed'
  where jsonb_typeof(save_fault.broke) = 'object';
$$;

-- What the owners behind these reviews said, one review for each owner:
--   asked: how many answered     had: how many ever had a problem     long: how many had none in more than a year
--   parts: [{ part, owners, started: { month: 2, … }, fixed: { free: 1, … } }], the most common first
-- An owner who names the same part twice counts once for it, with the newest answer.
create function private.faults_in(reviews uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with said as (
    select * from public.experience_faults f where f.experience_id = any (faults_in.reviews)
  ), owners as (
    select s.experience_id as id, bool_or(s.wrong) as had from said s group by s.experience_id
  ), named as (
    select distinct on (s.experience_id, s.part) s.part, s.started, s.fixed
    from said s where s.wrong order by s.experience_id, s.part, s.about desc
  ), parts as (
    select n.part, count(*) as owners,
           jsonb_strip_nulls(jsonb_build_object(
             'month', nullif(count(*) filter (where n.started = 'month'), 0),
             'half', nullif(count(*) filter (where n.started = 'half'), 0),
             'year', nullif(count(*) filter (where n.started = 'year'), 0),
             'later', nullif(count(*) filter (where n.started = 'later'), 0))) as started,
           jsonb_strip_nulls(jsonb_build_object(
             'free', nullif(count(*) filter (where n.fixed = 'free'), 0),
             'paid', nullif(count(*) filter (where n.fixed = 'paid'), 0),
             'no', nullif(count(*) filter (where n.fixed = 'no'), 0))) as fixed
    from named n group by n.part
  )
  select jsonb_build_object(
    'asked', (select count(*) from owners),
    'had', (select count(*) from owners o where o.had),
    'long', (
      select count(*) from owners o join public.experiences e on e.id = o.id
      where not o.had and (e.usage = 'More than a year' or exists (
        select 1 from public.experience_checkins c where c.experience_id = e.id and c.after_months >= 12))),
    'parts', (
      select coalesce(jsonb_agg(to_jsonb(p) order by p.owners desc, p.part), '[]') from parts p));
$$;

-- The same for a product, from the reviews everyone can find that would count in a verdict. Name the product itself,
-- or one of its public reviews.
create function public.when_it_broke(product uuid default null, review uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.faults_in(array(
    select distinct on (e.author_id) e.id
    from public.experiences e
    where e.entity_id = coalesce(when_it_broke.product, (
        select r.entity_id from public.experiences r
        where r.id = when_it_broke.review and r.published_at is not null and r.hidden_at is null))
      and e.published_at is not null and e.hidden_at is null and e.author_id is not null
      and e.incentive is not true and char_length(e.body) >= 40
      and (e.usage not in ('One day (first impression)', 'Less than a week')
           or exists (select 1 from public.experience_checkins c where c.experience_id = e.id))
      and exists (select 1 from public.experience_faults f where f.experience_id = e.id)
    order by e.author_id, e.created_at desc))
  where auth.uid() is not null;
$$;

-- What was answered with these reviews, as far as you may read them.
create function public.faults_of(reviews uuid[])
returns table (review uuid, after integer, wrong boolean, part text, started text, fixed text)
language sql
stable
security definer
set search_path = ''
as $$
  select f.experience_id, coalesce(c.after_months, 0)::integer, f.wrong, f.part, f.started, f.fixed
  from public.experience_faults f
  join public.experiences e on e.id = f.experience_id
  left join public.experience_checkins c on c.experience_id = f.experience_id and c.due = f.about
  where auth.uid() is not null and cardinality(faults_of.reviews) <= 300
    and f.experience_id = any (faults_of.reviews) and e.hidden_at is null
    and ((e.published_at is not null and e.author_id is not null) or exists (
      select 1 from public.messages m
      where m.experience_id = e.id and m.hidden_at is null and private.is_member(m.community_id)
    ))
  order by f.experience_id, f.about;
$$;

-- ---- the three forms have one more question ----

drop function public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean, text);
create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null, options uuid[] default '{}', incentive boolean default null,
  publish boolean default false, device_model text default null, problem text default '', remind boolean default false,
  not_for text default '', broke jsonb default null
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
  perform private.save_fault(new_review, 0, post_review.broke);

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

drop function public.post_own_review(text, text, text, text, integer, text, boolean, boolean);
create function public.post_own_review(
  product text, in_category text, used_for text, body text, rating integer,
  not_for text default '', incentive boolean default false, remind boolean default false, broke jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  entity uuid;
  words text := btrim(coalesce(post_own_review.body, ''));
  new_review uuid;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  -- The same length as a review needs to count in a verdict, and a rating, without which it says little.
  if char_length(btrim(coalesce(post_own_review.product, ''))) not between 1 and 120
    or char_length(words) not between 40 and 2000 or post_own_review.rating is null then
    raise exception 'Something is missing in this review' using errcode = 'check_violation';
  end if;

  -- One at a time for each person, so that the limit holds.
  perform pg_advisory_xact_lock(hashtextextended('own review ' || me::text, 0));
  if (select count(*) from public.experiences e
      where e.author_id = me and e.created_at > now() - interval '1 day'
        and not exists (select 1 from public.messages m where m.experience_id = e.id)) >= 5 then
    -- src/lib/liveChat.js turns these codes into messages for the member.
    raise exception 'Too many reviews in one day' using errcode = 'VZ006';
  end if;

  entity := private.entity_for(btrim(post_own_review.product), post_own_review.in_category);
  if exists (select 1 from public.experiences e
             where e.author_id = me and e.entity_id = entity and lower(btrim(e.body)) = lower(words)) then
    raise exception 'This review was already written' using errcode = 'VZ002';
  end if;

  insert into public.experiences (author_id, product, entity_id, usage, rating, body, incentive, published_at, remind, not_for)
  values (me, btrim(post_own_review.product), entity, post_own_review.used_for, post_own_review.rating, words,
          coalesce(post_own_review.incentive, false), now(), coalesce(post_own_review.remind, false),
          btrim(regexp_replace(coalesce(post_own_review.not_for, ''), '\s+', ' ', 'g')))
  returning id into new_review;
  perform private.save_fault(new_review, 0, post_own_review.broke);

  -- Whoever asks for reminders again wants them again.
  if post_own_review.remind then
    insert into public.preferences as f (user_id, checkin_emails) values (me, true)
    on conflict (user_id) do update set checkin_emails = true;
  end if;
  return new_review;
end;
$$;

drop function public.check_in(uuid, boolean, text, text, text);
create function public.check_in(review uuid, again boolean, happy text default null, gone text default null, problems text default '', broke jsonb default null)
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
  perform private.save_fault(check_in.review, asked, check_in.broke);
  return true;
end;
$$;

-- The question offers other parts for shoes than for a phone, so it has to know the category.
drop function public.due_checkins();
create function public.due_checkins()
returns table (id uuid, product text, due integer, category text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.product, d.due, n.category
  from public.experiences e
  join public.entities n on n.id = e.entity_id
  cross join lateral (select private.checkin_due(e.id) as due) d
  where e.author_id = auth.uid() and d.due is not null
  order by e.created_at;
$$;

-- ---- under the verdict: broke, from the reviews that count ----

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
      ) w),
    'broke', private.faults_in(array_agg(v.id)))
  from private.evidence_of(verdict_of.community) v;
$$;

revoke all on function
  private.save_fault(uuid, integer, jsonb), private.faults_in(uuid[]), public.when_it_broke(uuid, uuid), public.faults_of(uuid[]),
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean, text, jsonb),
  public.post_own_review(text, text, text, text, integer, text, boolean, boolean, jsonb),
  public.check_in(uuid, boolean, text, text, text, jsonb), public.due_checkins()
  from public, anon, authenticated;
grant execute on function
  public.when_it_broke(uuid, uuid), public.faults_of(uuid[]),
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean, text, jsonb),
  public.post_own_review(text, text, text, text, integer, text, boolean, boolean, jsonb),
  public.check_in(uuid, boolean, text, text, text, jsonb), public.due_checkins()
  to authenticated;

commit;
