-- VEYZO: privacy and size limits for suggestion requests. For use before real members join.
-- Run after 20261228100000_requests.sql, together with the matching change in src/lib/requests.js.

begin;

-- 1. The app limits a priority to 40 characters. The database now does too.
-- Members can add requests but never change them, so checking new rows is enough.
create or replace function private.set_request_times()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(new.priorities || new.own_priorities) as item
    where item is null or char_length(item) > 40
  ) then
    raise exception 'A priority can have at most 40 characters' using errcode = 'check_violation';
  end if;
  new.created_at := now();
  new.closes_at := new.created_at + make_interval(days => new.open_days);
  new.closed_at := null;
  return new;
end;
$$;

-- 2. The public list in "Write a review", without saying who asked.
-- It takes no input, so a caller cannot ask for link-only, invite-only or closed requests.
-- share_id is needed: "View request" opens the shared page with it.
create function public.public_requests()
returns table (
  id uuid, share_id uuid,
  product text, category text, variant text, variant_unsure boolean,
  budget_mode text, budget_min integer, budget_max integer,
  priorities text[], note text, visibility text,
  created_at timestamptz, closes_at timestamptz, closed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.share_id,
         r.product, r.category, r.variant, r.variant_unsure,
         r.budget_mode, r.budget_min, r.budget_max,
         r.priorities, r.note, r.visibility,
         r.created_at, r.closes_at, r.closed_at
  from public.requests r
  where r.visibility = 'public' and r.closed_at is null and r.closes_at > now()
    and r.owner_id <> (select auth.uid())
  order by r.created_at desc
  limit 60;
$$;

revoke all on function public.public_requests() from public, anon, authenticated;
grant execute on function public.public_requests() to authenticated;

-- 3. Members no longer read other people's rows directly, so owner_id stays private.
drop policy "Members can read open public requests" on public.requests;

commit;
