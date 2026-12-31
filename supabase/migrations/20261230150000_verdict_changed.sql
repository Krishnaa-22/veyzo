-- VEYZO: whoever asked is told when later reviews change the verdict. Run after 20261230120000_when_it_broke.sql.
-- Every line of that card is counted here. No AI is asked.

begin;

-- rating: the average when the request closed. seen: the newest verdict the asker was shown after that.
alter table public.request_verdicts
  add column rating numeric,
  add column seen text check (seen in ('RECOMMEND', 'CONSIDER', 'NOT RECOMMENDED', 'INSUFFICIENT EVIDENCE')),
  add column seen_rating numeric,
  add column seen_at timestamptz(3),
  add check ((seen is null) = (seen_at is null));

-- The average of the ratings that count, or nothing when there are fewer than two.
create function private.rating_of(community uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(v.rating) >= 2 then round(avg(v.rating), 1) end from private.evidence_of(rating_of.community) v;
$$;

create or replace function private.keep_verdicts()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.request_verdicts (request_id, verdict, rating)
  select r.id, private.verdict_of(c.id) ->> 'verdict', private.rating_of(c.id)
  from public.requests r join public.communities c on c.request_id = r.id
  where least(r.closed_at, r.closes_at) <= now()
    and not exists (select 1 from public.request_verdicts v where v.request_id = r.id)
  order by r.closes_at
  limit 200
  on conflict (request_id) do nothing;
$$;

-- Your requests whose verdict is another one than you last saw, for three months after they closed. Not when you have
-- told us that you bought something, and of several requests about one product only the newest.
--   reviews: how many are new since then     checkins: how many of the others have a new check-in
--   parts: what new answers say went wrong   owners: how many owners said so
create function public.changed_verdicts()
returns table (
  id uuid, product text, share_id uuid, closed_at timestamptz, was text, now text, rating_was numeric, rating_now numeric,
  reviews integer, checkins integer, parts text[], owners integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select r.id, r.product, r.share_id, c.id as community, v.created_at as closed_at,
           coalesce(v.seen, v.verdict) as was, coalesce(v.seen_at, v.created_at) as since,
           case when v.seen is null then v.rating else v.seen_rating end as rating
    from public.requests r
    join public.communities c on c.request_id = r.id
    join public.request_verdicts v on v.request_id = r.id
    where r.owner_id = auth.uid() and r.hidden_at is null and v.created_at > now() - interval '3 months'
      and not exists (select 1 from public.outcomes o where o.request_id = r.id and o.bought <> 'no')
      and not exists (
        select 1 from public.requests n
        where n.owner_id = r.owner_id and n.entity_id = r.entity_id and n.hidden_at is null
          and (n.created_at, n.id) > (r.created_at, r.id))
  )
  select m.id, m.product, m.share_id, m.closed_at, m.was, d.verdict, m.rating, private.rating_of(m.community),
         s.reviews, s.checkins, f.parts, f.owners
  from mine m
  cross join lateral (select private.verdict_of(m.community) ->> 'verdict' as verdict) d
  cross join lateral (
    select count(*) filter (where x.fresh)::integer as reviews,
           count(*) filter (where not x.fresh and exists (
             select 1 from public.experience_checkins k where k.experience_id = x.id and k.created_at > m.since
           ))::integer as checkins
    from (
      -- One from another community is new to you from the moment everyone can find it.
      select v.id, case when v.here then e.created_at else greatest(e.created_at, e.published_at) end > m.since as fresh
      from private.evidence_of(m.community) v join public.experiences e on e.id = v.id
    ) x
  ) s
  cross join lateral (
    select coalesce(array_agg(distinct b.part), '{}') as parts, count(distinct b.experience_id)::integer as owners
    from private.evidence_of(m.community) v join public.experience_faults b on b.experience_id = v.id
    where b.wrong and b.created_at > m.since
  ) f
  where d.verdict <> m.was
  order by m.closed_at desc;
$$;

-- "Got it": the verdict that was shown, so that a change in the meantime is still told.
create function public.saw_verdict(request uuid, verdict text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.request_verdicts v
  set seen = saw_verdict.verdict, seen_at = now(), seen_rating = private.rating_of(c.id)
  from public.requests r join public.communities c on c.request_id = r.id
  where v.request_id = saw_verdict.request and r.id = v.request_id and r.owner_id = auth.uid()
    and saw_verdict.verdict is not null;
  return found;
end;
$$;

-- before: what we said when the request closed, once it has.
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
    'broke', private.faults_in(array_agg(v.id)),
    'before', (
      select jsonb_build_object('verdict', q.verdict, 'at', q.created_at)
      from public.request_verdicts q join public.communities c on c.request_id = q.request_id
      where c.id = verdict_of.community))
  from private.evidence_of(verdict_of.community) v;
$$;

revoke all on function
  private.rating_of(uuid), private.keep_verdicts(), private.verdict_of(uuid), public.changed_verdicts(), public.saw_verdict(uuid, text)
  from public, anon, authenticated;
grant execute on function public.changed_verdicts(), public.saw_verdict(uuid, text) to authenticated;

commit;
