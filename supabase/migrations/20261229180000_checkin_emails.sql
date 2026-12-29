-- VEYZO: an email when it is time to check in again, for those who asked for it.
-- Run after 20261229150000_same_here.sql. The emails are sent by supabase/functions/reminders.

begin;

-- Asked for with the review. The preference switches all of them off at once.
alter table public.experiences add column remind boolean not null default false;
alter table public.preferences add column checkin_emails boolean not null default true;

-- One email for each question at most. A row is written before the email leaves.
create table public.checkin_emails (
  experience_id uuid not null references public.experiences (id) on delete cascade,
  due smallint not null check (due in (1, 6, 12)),
  -- given back because it could not be sent; tried three times at most
  waiting boolean not null default false,
  tries smallint not null default 1,
  created_at timestamptz(3) not null default now(),
  primary key (experience_id, due)
);
alter table public.checkin_emails enable row level security;
revoke all on public.checkin_emails from anon, authenticated;

-- The secret in the "Stop these emails" link, which has to work without signing in.
create table public.email_stops (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  token uuid not null unique default gen_random_uuid()
);
alter table public.email_stops enable row level security;
revoke all on public.email_stops from anon, authenticated;

-- What has to be sent now. Whoever gets a row has to send it, or give it back. A question that came up more than two
-- weeks ago is left alone: then something was broken, and a late flood of emails helps nobody.
create function public.claim_checkin_emails(at_most integer default 30)
returns table (review uuid, due integer, product text, email text, stop uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  one record;
begin
  for one in
    select e.id, d.due, e.product, u.email::text as address, e.author_id
    from public.experiences e
    join auth.users u on u.id = e.author_id
    left join public.preferences f on f.user_id = e.author_id
    cross join lateral (select private.checkin_due(e.id) as due) d
    where e.remind and coalesce(f.checkin_emails, true)
      and u.email is not null and u.email_confirmed_at is not null
      and d.due is not null
      and e.created_at + make_interval(months => d.due) > now() - interval '14 days'
      and not exists (select 1 from public.checkin_emails s where s.experience_id = e.id and s.due = d.due
                        and (not s.waiting or s.tries >= 3))
    order by e.created_at
    limit least(greatest(at_most, 0), 100)
  loop
    insert into public.checkin_emails as s (experience_id, due) values (one.id, one.due)
    on conflict on constraint checkin_emails_pkey do update set waiting = false, tries = s.tries + 1
      where s.waiting and s.tries < 3;
    continue when not found; -- another run was faster
    insert into public.email_stops as t (user_id) values (one.author_id)
    on conflict on constraint email_stops_pkey do nothing;
    review := one.id;
    due := one.due;
    product := one.product;
    email := one.address;
    select t.token into stop from public.email_stops t where t.user_id = one.author_id;
    return next;
  end loop;
end;
$$;

-- It could not be sent: a later run may try again. counts: false when the mailbox was the problem, not this address.
create function public.release_checkin_email(review uuid, due integer, counts boolean default true)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.checkin_emails s
  set waiting = true, tries = case when release_checkin_email.counts then s.tries else s.tries - 1 end
  where s.experience_id = release_checkin_email.review and s.due = release_checkin_email.due;
$$;

-- For the link in the email. It never says whether the secret was right.
create function public.stop_checkin_emails(secret uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.preferences as f (user_id, checkin_emails)
  select t.user_id, false from public.email_stops t where t.token = stop_checkin_emails.secret
  on conflict (user_id) do update set checkin_emails = false;
$$;

-- ---- the review form has one more tick box ----

drop function public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text);
create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null, options uuid[] default '{}', incentive boolean default null,
  publish boolean default false, device_model text default null, problem text default '', remind boolean default false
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
                                  published_at, sent_from, problem, remind)
  values (me, about.product, about.entity_id, coalesce(post_review.variant, ''), post_review.used_for,
          post_review.rating, coalesce(post_review.features, ''), post_review.body, post_review.incentive,
          case when post_review.publish then now() end,
          case when about.category = 'Phone' then private.phone_of(post_review.device_model, about.product) end,
          btrim(coalesce(post_review.problem, '')), coalesce(post_review.remind, false))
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

revoke all on function
  public.claim_checkin_emails(integer), public.release_checkin_email(uuid, integer, boolean), public.stop_checkin_emails(uuid),
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.claim_checkin_emails(integer), public.release_checkin_email(uuid, integer, boolean) to service_role;
grant execute on function public.stop_checkin_emails(uuid) to anon, authenticated;
grant execute on function
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text, boolean)
  to authenticated;

-- ---- every hour between 9:47 and 19:47 in India ----

-- The address is the one of this Supabase project. Calling it by hand is harmless: it only sends what is due, once.
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
    and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('checkin-emails', '17 4-14 * * *', $job$
      select net.http_post(
        url := 'https://glhhcmviiwujbleoowqa.supabase.co/functions/v1/reminders',
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
      );
    $job$);
  end if;
end;
$do$;

commit;
