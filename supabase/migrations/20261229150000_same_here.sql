-- VEYZO: owners name a problem, and other owners of the product say whether they have it too.
-- Run after 20261229120000_checkins_and_sent_from.sql.

begin;

alter table public.experiences add column problem text not null default '' check (char_length(problem) <= 300);

-- about: 0 is the problem named in the review, 1, 6 and 12 are the ones named in its check-ins.
create table public.problem_votes (
  experience_id uuid not null references public.experiences (id) on delete cascade,
  about smallint not null check (about in (0, 1, 6, 12)),
  voter_id uuid not null references public.profiles (id) on delete cascade,
  same boolean not null,
  created_at timestamptz(3) not null default now(),
  primary key (experience_id, about, voter_id)
);
create index problem_votes_voter on public.problem_votes (voter_id);
alter table public.problem_votes enable row level security;
revoke all on public.problem_votes from anon, authenticated;

-- Somebody with a review of this product that is not hidden and was not paid for.
create function private.owns_product(person uuid, entity uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.experiences e
    where e.author_id = owns_product.person and e.entity_id = owns_product.entity
      and e.hidden_at is null and e.incentive is not true
  );
$$;

-- The problems of these reviews, as far as you may read them. A vote counts as long as the voter has a review of the
-- product. after: months between the review and the check-in, 0 for the review. can_vote: you own it and did not write it.
create function public.problems_of(reviews uuid[])
returns table (
  review uuid, about integer, after integer, problem text,
  same integer, other integer, mine boolean, can_vote boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, p.about, p.after, p.problem, coalesce(n.same, 0), coalesce(n.other, 0),
         (select v.same from public.problem_votes v
          where v.experience_id = e.id and v.about = p.about and v.voter_id = auth.uid()),
         e.author_id is distinct from auth.uid() and private.owns_product(auth.uid(), e.entity_id)
  from public.experiences e
  cross join lateral (
    select 0 as about, 0 as after, e.problem
    union all
    select c.due, c.after_months, c.problems from public.experience_checkins c where c.experience_id = e.id
  ) p
  cross join lateral (
    select count(*) filter (where v.same)::integer as same, count(*) filter (where not v.same)::integer as other
    from public.problem_votes v
    where v.experience_id = e.id and v.about = p.about and private.owns_product(v.voter_id, e.entity_id)
  ) n
  where auth.uid() is not null and cardinality(problems_of.reviews) <= 300
    and e.id = any (problems_of.reviews) and e.hidden_at is null and p.problem <> ''
    and ((e.published_at is not null and e.author_id is not null) or exists (
      select 1 from public.messages m
      where m.experience_id = e.id and m.hidden_at is null and private.is_member(m.community_id)
    ))
  order by e.id, p.about;
$$;

-- same: true, false, or nothing to take the vote back. False when you may not vote on this.
create function public.vote_problem(review uuid, about integer, same boolean default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.problems_of(array[vote_problem.review]) p
    where p.about = vote_problem.about and p.can_vote
  ) then
    return false;
  end if;
  if vote_problem.same is null then
    delete from public.problem_votes v
    where v.experience_id = vote_problem.review and v.about = vote_problem.about and v.voter_id = auth.uid();
  else
    insert into public.problem_votes as v (experience_id, about, voter_id, same)
    values (vote_problem.review, vote_problem.about, auth.uid(), vote_problem.same)
    on conflict on constraint problem_votes_pkey do update set same = excluded.same;
  end if;
  return true;
end;
$$;

-- ---- the review form has one more box ----

drop function public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text);
create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null, options uuid[] default '{}', incentive boolean default null,
  publish boolean default false, device_model text default null, problem text default ''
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
                                  published_at, sent_from, problem)
  values (me, about.product, about.entity_id, coalesce(post_review.variant, ''), post_review.used_for,
          post_review.rating, coalesce(post_review.features, ''), post_review.body, post_review.incentive,
          case when post_review.publish then now() end,
          case when about.category = 'Phone' then private.phone_of(post_review.device_model, about.product) end,
          btrim(coalesce(post_review.problem, '')))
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

-- ---- the AI reads the problem with the review ----

create or replace function private.evidence_of(community uuid)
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
           e.id, s.here, e.variant, e.usage, t.rating, e.rating as given, e.features,
           e.body || case when e.problem <> '' then E'\nProblem: ' || e.problem else '' end as body, t.later, e.created_at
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
    (select string_agg('Check-in: ' || c.problems, E'\n' order by c.due)
     from public.experience_checkins c where c.experience_id = later_words.review and c.problems <> '')), '');
$$;

revoke all on function
  private.owns_product(uuid, uuid), public.problems_of(uuid[]), public.vote_problem(uuid, integer, boolean),
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text)
  from public, anon, authenticated;
grant execute on function
  public.problems_of(uuid[]), public.vote_problem(uuid, integer, boolean),
  public.post_review(uuid, text, text, text, integer, text, text, text, text, text, uuid[], boolean, boolean, text, text)
  to authenticated;

commit;
