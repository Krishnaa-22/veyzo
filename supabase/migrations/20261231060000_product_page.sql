-- VEYZO: a page for each product that anybody can read, without an account. Run after 20261230150000_verdict_changed.sql.
-- "Everyone on Veyzo" is less than "anyone". So only the reviews whose writers were told about this are on it: the
-- three functions below say so with anyone. Reviews from before, and from pages that were still open, stay inside.

begin;

alter table public.experiences add column open_at timestamptz(3);
create index experiences_open on public.experiences (entity_id, open_at desc) where open_at is not null;

drop function public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean, text, jsonb);
create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null, options uuid[] default '{}', incentive boolean default null,
  publish boolean default false, device_model text default null, problem text default '', remind boolean default false,
  not_for text default '', broke jsonb default null, anyone boolean default false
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
                                  published_at, open_at, sent_from, problem, remind, not_for)
  values (me, about.product, about.entity_id, coalesce(post_review.variant, ''), post_review.used_for,
          post_review.rating, coalesce(post_review.features, ''), post_review.body, post_review.incentive,
          case when post_review.publish then now() end,
          case when post_review.publish and post_review.anyone then now() end,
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

drop function public.post_own_review(text, text, text, text, integer, text, boolean, boolean, jsonb);
create function public.post_own_review(
  product text, in_category text, used_for text, body text, rating integer,
  not_for text default '', incentive boolean default false, remind boolean default false, broke jsonb default null,
  anyone boolean default false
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

  insert into public.experiences (author_id, product, entity_id, usage, rating, body, incentive, published_at, open_at, remind, not_for)
  values (me, btrim(post_own_review.product), entity, post_own_review.used_for, post_own_review.rating, words,
          coalesce(post_own_review.incentive, false), now(), case when post_own_review.anyone then now() end,
          coalesce(post_own_review.remind, false),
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

drop function public.set_published(uuid, boolean);
create function public.set_published(review uuid, publish boolean, anyone boolean default false)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.experiences e
  set published_at = case when set_published.publish then coalesce(e.published_at, now()) end,
      open_at = case when set_published.publish and set_published.anyone then coalesce(e.open_at, now()) end
  where e.id = set_published.review and e.author_id = auth.uid() and e.hidden_at is null;
  return found;
end;
$$;

-- The page of a product, or of the product of a review on it. Nothing when nobody opened a review of it.
-- It never says who wrote something: no name, no account, no id, and only the month.
-- The numbers follow the same rules as a verdict, but count only the reviews that are on this page.
create function public.product_page(item uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with shown as (
    select e.*, private.rating_now(e.id, e.rating) as stars, private.checkins_of(e.id) as later
    from public.experiences e
    where e.entity_id = coalesce(
        (select n.id from public.entities n where n.id = product_page.item),
        (select r.entity_id from public.experiences r
         where r.id = product_page.item and r.open_at is not null and r.published_at is not null
           and r.hidden_at is null and r.author_id is not null))
      and e.open_at is not null and e.published_at is not null and e.hidden_at is null and e.author_id is not null
  ), counted as (
    select distinct on (s.author_id) s.id, s.stars, s.not_for, s.created_at
    from shown s
    where s.incentive is not true and char_length(s.body) >= 40
      and (s.usage not in ('One day (first impression)', 'Less than a week') or s.later <> '[]')
    order by s.author_id, (s.stars is not null) desc, s.created_at desc
  ), asked as (
    select distinct on (s.author_id) c.again
    from shown s join public.experience_checkins c on c.experience_id = s.id
    where c.after_months >= 6 and s.incentive is not true
    order by s.author_id, c.created_at desc
  ), warned as (
    select distinct on (lower(c.not_for)) c.not_for, c.created_at
    from counted c where c.not_for <> '' order by lower(c.not_for), c.created_at desc
  )
  select jsonb_build_object(
    'id', n.id,
    'product', (select s.product from shown s order by s.open_at desc limit 1),
    'category', n.category,
    'verdict', v.verdict, 'rating', v.rating, 'owners', v.owners,
    'again', (select count(*) from asked a where a.again),
    'asked', (select count(*) from asked),
    'avoid', (
      select coalesce(jsonb_agg(w.not_for order by w.created_at desc), '[]')
      from (select * from warned order by created_at desc limit 5) w),
    'broke', private.faults_in(array(select c.id from counted c)),
    'total', (select count(*) from shown),
    'reviews', (
      select jsonb_agg(jsonb_build_object(
        'variant', s.variant, 'usage', s.usage, 'rating', s.rating, 'features', s.features, 'body', s.body,
        'not_for', s.not_for, 'incentive', s.incentive is true, 'month', to_char(s.created_at, 'YYYY-MM'), 'later', s.later,
        'faults', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'after', coalesce(c.after_months, 0), 'wrong', f.wrong, 'part', f.part, 'started', f.started, 'fixed', f.fixed)
            order by f.about), '[]')
          from public.experience_faults f
          left join public.experience_checkins c on c.experience_id = f.experience_id and c.due = f.about
          where f.experience_id = s.id)
      ) order by s.created_at desc)
      from (select * from shown order by created_at desc limit 50) s))
  from public.entities n
  cross join lateral (
    select case when count(c.stars) < 2 then 'INSUFFICIENT EVIDENCE'
                when avg(c.stars) >= 4 then 'RECOMMEND'
                when avg(c.stars) <= 2 then 'NOT RECOMMENDED'
                else 'CONSIDER' end as verdict,
           case when count(c.stars) >= 2 then round(avg(c.stars), 1) end as rating,
           count(*) as owners
    from counted c
  ) v
  where n.id = (select s.entity_id from shown s limit 1);
$$;

revoke all on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean, text, jsonb, boolean), public.post_own_review(text, text, text, text, integer, text, boolean, boolean, jsonb, boolean),
  public.set_published(uuid, boolean, boolean), public.product_page(uuid)
  from public, anon, authenticated;
grant execute on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean, text, jsonb, boolean), public.post_own_review(text, text, text, text, integer, text, boolean, boolean, jsonb, boolean),
  public.set_published(uuid, boolean, boolean)
  to authenticated;
grant execute on function public.product_page(uuid) to anon, authenticated;

commit;
