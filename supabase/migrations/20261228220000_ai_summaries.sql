-- VEYZO: AI summaries that only use reviews on Veyzo, and that name the reviews behind every point.
-- Run after 20261228210000_find_reviews.sql. The AI itself is called by supabase/functions/summary.

begin;

create table public.ai_insights (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  requested_by uuid references public.profiles (id) on delete set null,
  -- Changes with every review and need it was made from. A summary is shown only while this still fits.
  fingerprint text not null,
  state text not null default 'running' check (state in ('running', 'done', 'failed')),
  -- { overall, good, bad, mixed, use: [{ text, sources: [review ids] }], missing: [text] }
  content jsonb,
  model text not null default '',
  created_at timestamptz(3) not null default now()
);

create index ai_insights_community on public.ai_insights (community_id, created_at desc);
create index ai_insights_day on public.ai_insights (created_at);

-- Which reviews a summary points to.
create table public.ai_insight_sources (
  insight_id uuid not null references public.ai_insights (id) on delete cascade,
  experience_id uuid not null references public.experiences (id) on delete cascade,
  primary key (insight_id, experience_id)
);

alter table public.ai_insights enable row level security;
alter table public.ai_insight_sources enable row level security;
revoke all on public.ai_insights, public.ai_insight_sources from anon, authenticated;

-- The reviews that count for a community: those shown in it, and those about the same product that their
-- writers let everyone find. src/lib/communities.js has the same rule for what counts.
create function private.evidence_of(community uuid)
returns table (id uuid, here boolean, variant text, usage text, rating integer, features text, body text, tags jsonb, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, s.here, e.variant, e.usage, e.rating, e.features, e.body, private.tags_of(e.id), e.created_at
  from public.experiences e
  join public.communities c on c.id = evidence_of.community
  join public.requests r on r.id = c.request_id
  cross join lateral (
    select exists (
      select 1 from public.messages m
      where m.community_id = c.id and m.experience_id = e.id and m.hidden_at is null
    ) as here
  ) s
  where e.entity_id = r.entity_id and e.hidden_at is null
    and (s.here or (e.published_at is not null and e.author_id is not null))
    and e.incentive is not true
    and e.usage not in ('One day (first impression)', 'Less than a week')
    and char_length(e.body) >= 40
  order by s.here desc, e.created_at desc
  limit 60;
$$;

-- { verdict, count, elsewhere, confidence }: a simple rule over the ratings, not the AI.
create function private.verdict_of(community uuid)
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
    'confidence', case when count(*) < 5 then 'low' when count(*) < 15 then 'medium' else 'high' end)
  from private.evidence_of(verdict_of.community) v;
$$;

create function public.community_verdict(community uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.verdict_of(community_verdict.community) where private.is_member(community_verdict.community);
$$;

-- The summary of a community for one of its members. state says what there is:
--   ready: content and sources        few: fewer than two reviews count
--   busy:  it is being written now    limit: enough for today
--   write: nothing fits yet. job and material are for the AI; the caller has to finish the job.
create function public.request_summary(community uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  answer jsonb;
  material jsonb;
  mark text;
  made public.ai_insights;
  job uuid;
begin
  if me is null or not private.is_member(request_summary.community) then
    raise exception 'Not a member' using errcode = 'insufficient_privilege';
  end if;
  answer := private.verdict_of(request_summary.community);
  if (answer ->> 'count')::integer < 2 then return answer || '{"state": "few"}'; end if;

  -- No names, no accounts and no note: the AI does not need to know who is who.
  select jsonb_build_object(
    'product', r.product, 'category', r.category, 'variant', r.variant,
    'budget_mode', r.budget_mode, 'budget_min', r.budget_min, 'budget_max', r.budget_max, 'needs', to_jsonb(r.priorities),
    'reviews', (select jsonb_agg(to_jsonb(v) - 'here' - 'created_at' order by v.id) from private.evidence_of(c.id) v))
  into material
  from public.communities c join public.requests r on r.id = c.request_id
  where c.id = request_summary.community;
  mark := md5('1' || material::text);

  -- One at a time for each community, so that two people opening it together pay for one summary.
  perform pg_advisory_xact_lock(hashtextextended('summary ' || request_summary.community::text, 0));

  select * into made from public.ai_insights i
  where i.community_id = request_summary.community and i.fingerprint = mark and i.state = 'done'
  order by i.created_at desc limit 1;
  if found then
    return answer || jsonb_build_object('state', 'ready', 'content', made.content, 'sources', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'usage', e.usage, 'rating', e.rating, 'text', left(e.body, 160),
        'by', case when e.author_id is null then 'Former member'
                   when e.author_id = me then 'You'
                   when f.show_name and btrim(d.full_name) <> '' then split_part(btrim(d.full_name), ' ', 1)
                   else p.public_name end)), '[]')
      from public.ai_insight_sources s
      join public.experiences e on e.id = s.experience_id
      left join public.profiles p on p.id = e.author_id
      left join public.profile_details d on d.user_id = e.author_id
      left join public.preferences f on f.user_id = e.author_id
      where s.insight_id = made.id));
  end if;

  if exists (select 1 from public.ai_insights i
             where i.community_id = request_summary.community and i.state = 'running'
               and i.created_at > now() - interval '90 seconds') then
    return answer || '{"state": "busy"}';
  end if;

  -- Every summary costs money: 20 a day for one person, 10 for one community, 300 for all of Veyzo.
  if (select count(*) from public.ai_insights i where i.created_at > now() - interval '1 day') >= 300
    or (select count(*) from public.ai_insights i
        where i.created_at > now() - interval '1 day' and i.requested_by = me) >= 20
    or (select count(*) from public.ai_insights i
        where i.created_at > now() - interval '1 day' and i.community_id = request_summary.community) >= 10 then
    return answer || '{"state": "limit"}';
  end if;

  insert into public.ai_insights (community_id, requested_by, fingerprint)
  values (request_summary.community, me, mark) returning id into job;
  return answer || jsonb_build_object('state', 'write', 'job', job, 'material', material);
end;
$$;

-- Only for the server: otherwise anybody could write a "summary" of their own.
-- Without content the job has failed.
create function public.finish_summary(job uuid, content jsonb default null, model text default '')
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  about uuid;
begin
  update public.ai_insights i
  set state = case when finish_summary.content is null then 'failed' else 'done' end,
      content = finish_summary.content, model = left(coalesce(finish_summary.model, ''), 100)
  where i.id = finish_summary.job and i.state = 'running'
  returning i.community_id into about;
  if about is null then return false; end if;
  if finish_summary.content is null then return true; end if;

  insert into public.ai_insight_sources (insight_id, experience_id)
  select distinct finish_summary.job, v.id
  from private.evidence_of(about) v
  where strpos(finish_summary.content::text, v.id::text) > 0;

  -- Older ones no longer fit the reviews. Their words go; the rows stay a while for the daily limits.
  update public.ai_insights i set content = null, state = 'failed'
  where i.community_id = about and i.id <> finish_summary.job and i.state = 'done';
  return true;
end;
$$;

revoke all on function
  private.evidence_of(uuid), private.verdict_of(uuid), public.community_verdict(uuid),
  public.request_summary(uuid), public.finish_summary(uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.community_verdict(uuid), public.request_summary(uuid) to authenticated;
grant execute on function public.finish_summary(uuid, jsonb, text) to service_role;

commit;
