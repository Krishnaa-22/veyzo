-- VEYZO: suggestion requests ("Need a Suggestion" and "My Queries").
-- Run after 20261224110000_profiles.sql.

begin;

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  -- The secret part of the shared link. Anyone who has it can open a public or link-only request.
  share_id uuid not null unique default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  product text not null check (char_length(btrim(product)) between 1 and 120),
  category text not null check (category in ('Phone', 'Laptop', 'Clothing', 'Audio', 'Other')),
  variant text not null default '' check (char_length(variant) <= 80),
  variant_unsure boolean not null default false,
  budget_mode text not null check (budget_mode in ('max', 'range', 'none')),
  budget_min integer check (budget_min >= 0),
  budget_max integer check (budget_max > 0),
  -- priorities: what matters. own_priorities: the ones the person typed themselves.
  -- At most 100 each. src/lib/requests.js has the same limit and explains it before anything is sent.
  priorities text[] not null default '{}' check (cardinality(priorities) <= 100),
  own_priorities text[] not null default '{}' check (cardinality(own_priorities) <= 100),
  note text not null default '' check (char_length(note) <= 1000),
  visibility text not null check (visibility in ('public', 'link', 'invite')),
  open_days integer not null check (open_days between 1 and 14),
  -- Milliseconds, so the app can use the same moment as the number of the request.
  created_at timestamptz(3) not null default now(),
  closes_at timestamptz(3) not null,
  closed_at timestamptz(3),
  unique (owner_id, created_at),
  check (
    (budget_mode = 'none' and budget_min is null and budget_max is null)
    or (budget_mode = 'max' and budget_min is null and budget_max is not null)
    or (budget_mode = 'range' and budget_min is not null and budget_max is not null and budget_min <= budget_max)
  )
);

create index requests_public_open on public.requests (created_at desc)
  where visibility = 'public' and closed_at is null;

-- The database works out the closing time, so nobody can send their own.
create function private.set_request_times()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := now();
  new.closes_at := new.created_at + make_interval(days => new.open_days);
  new.closed_at := null;
  return new;
end;
$$;

revoke all on function private.set_request_times() from public, anon, authenticated;

create trigger set_request_times
  before insert on public.requests
  for each row execute function private.set_request_times();

alter table public.requests enable row level security;

revoke all on public.requests from anon, authenticated;
grant select, delete on public.requests to authenticated;
grant insert (product, category, variant, variant_unsure, budget_mode, budget_min, budget_max,
              priorities, own_priorities, note, visibility, open_days)
  on public.requests to authenticated;

create policy "Owners can read their requests"
  on public.requests for select to authenticated
  using ((select auth.uid()) = owner_id);

-- For the public list in "Write a review".
create policy "Members can read open public requests"
  on public.requests for select to authenticated
  using (visibility = 'public' and closed_at is null and closes_at > now());

create policy "Owners can create requests"
  on public.requests for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Owners can delete their requests"
  on public.requests for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Closing is one-way, so it is a function and not an ordinary update.
create function public.close_request(request_id uuid)
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  update public.requests
  set closed_at = coalesce(closed_at, least(now(), closes_at))
  where id = request_id and owner_id = auth.uid()
  returning closed_at;
$$;

revoke all on function public.close_request(uuid) from public, anon, authenticated;
grant execute on function public.close_request(uuid) to authenticated;

-- What a shared link shows. It works without an account and never says who asked.
-- Invite-only requests open only for their owner until invitations exist.
create function public.shared_request(link_id uuid)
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
    and (r.visibility in ('public', 'link') or r.owner_id = auth.uid());
$$;

revoke all on function public.shared_request(uuid) from public, anon, authenticated;
grant execute on function public.shared_request(uuid) to anon, authenticated;

commit;
