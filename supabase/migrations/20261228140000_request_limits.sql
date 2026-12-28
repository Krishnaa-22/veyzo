-- VEYZO: at most 10 open requests per member, and shared links that stop working 30 days after closing.
-- Run after 20261228110000_requests_hardening.sql.

begin;

-- 1. The same function as before, plus the limit on open requests.
-- Closing or deleting a request makes room for a new one.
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

  -- One new request at a time per member, so two sent at once cannot both take the last place.
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
  if (
    select count(*) from public.requests r
    where r.owner_id = new.owner_id and r.closed_at is null and r.closes_at > now()
  ) >= 10 then
    -- src/lib/requests.js turns this code into a message for the member.
    raise exception 'A member can have at most 10 open requests' using errcode = 'VZ001';
  end if;

  new.created_at := now();
  new.closes_at := new.created_at + make_interval(days => new.open_days);
  new.closed_at := null;
  return new;
end;
$$;

-- 2. The same function as before, but others lose access 30 days after the request closed.
-- The owner can always open it.
create or replace function public.shared_request(link_id uuid)
returns table (
  product text, category text, variant text, variant_unsure boolean,
  budget_mode text, budget_min integer, budget_max integer,
  priorities text[], note text, visibility text,
  created_at timestamptz, closes_at timestamptz, closed_at timestamptz, is_owner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.product, r.category, r.variant, r.variant_unsure,
         r.budget_mode, r.budget_min, r.budget_max,
         r.priorities, r.note, r.visibility,
         r.created_at, r.closes_at, r.closed_at,
         coalesce(r.owner_id = auth.uid(), false)
  from public.requests r
  where r.share_id = link_id
    and (
      r.owner_id = auth.uid()
      or (
        r.visibility in ('public', 'link')
        and coalesce(r.closed_at, r.closes_at) > now() - interval '30 days'
      )
    );
$$;

commit;
