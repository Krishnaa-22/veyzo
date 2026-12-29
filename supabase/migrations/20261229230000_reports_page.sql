-- VEYZO: the page where a moderator handles reports. Run after 20261229210000_was_veyzo_right.sql.
-- Who is a moderator is still decided only in the Supabase dashboard (public.moderators).

begin;

-- One row for each reported thing, not for each person who reported it, and never who that was.
-- done = false: what is waiting, most reported first. done = true: what was decided, newest first.
create function public.reports_page(done boolean default false)
returns table (
  report uuid, kind text, product text, content text, photo text, written_by text, mine boolean,
  times integer, reported_at timestamptz, state text, gone boolean, decided_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with things as (
    select p.*, p.kind || coalesce(
             case p.kind when 'message' then p.message_id when 'review' then p.experience_id else p.community_id end,
             p.id)::text as thing
    from public.reports p
    where private.is_moderator()
  ),
  grouped as (
    select t.thing, bool_or(t.state = 'open') as waiting, count(*) filter (where t.state = 'open') as open_times,
           count(*) as all_times
    from things t group by t.thing
  ),
  newest as (
    select distinct on (t.thing) t.* from things t order by t.thing, (t.state = 'open') desc, t.created_at desc
  )
  select n.id, n.kind, coalesce(r.product, e.product, ''),
         -- the path of a photo says nothing to a reader; the photo itself is shown
         btrim(regexp_replace(n.content, '(^|\n)Photo: [0-9a-f-]{36}/[0-9a-f-]{36}/[^\n]+$', ''), E'\n '),
         m.photo_path, coalesce(a.public_name, 'Former member'), n.about_id is not distinct from auth.uid(),
         (case when g.waiting then g.open_times else g.all_times end)::integer, n.created_at, n.state,
         case n.kind when 'message' then m.id is null or m.deleted_at is not null
                     when 'review' then e.id is null else c.id is null end,
         l.created_at
  from grouped g
  join newest n on n.thing = g.thing
  left join public.communities c on c.id = n.community_id
  left join public.requests r on r.id = c.request_id
  left join public.messages m on m.id = n.message_id
  left join public.experiences e on e.id = n.experience_id
  left join public.profiles a on a.id = n.about_id
  left join lateral (
    select max(x.created_at) as created_at
    from public.moderation_log x join things t on t.id = x.report_id
    where t.thing = g.thing
  ) l on true
  where g.waiting <> reports_page.done
  order by case when g.waiting then g.open_times end desc nulls last,
           case when g.waiting then n.created_at end,
           l.created_at desc nulls last
  limit 100;
$$;

-- How many things are waiting; empty for everyone who is not a moderator.
create function public.reports_waiting()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.is_moderator() then (
    select count(distinct p.kind || coalesce(
             case p.kind when 'message' then p.message_id when 'review' then p.experience_id else p.community_id end,
             p.id)::text)::integer
    from public.reports p where p.state = 'open') end;
$$;

-- A moderator can open a photo that was reported, also after it was hidden. No other photos.
create function private.may_judge_photo(path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_moderator() and exists (
    select 1 from public.reports p join public.messages m on m.id = p.message_id where m.photo_path = path
  );
$$;

revoke all on function public.reports_page(boolean), public.reports_waiting(), private.may_judge_photo(text)
  from public, anon, authenticated;
grant execute on function public.reports_page(boolean), public.reports_waiting(), private.may_judge_photo(text)
  to authenticated;

create policy "Moderators can see reported photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'chat-photos' and private.may_judge_photo(name));

commit;
