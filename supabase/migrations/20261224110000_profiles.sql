-- VEYZO: profile foundation.
-- Supabase Auth owns accounts and emails. These tables hold only what Veyzo adds.

begin;

-- Not exposed through the Data API. Internal functions live here.
create schema if not exists private;

-- What other signed-in members may see. Shared tables reference profiles.id.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  public_name text not null check (char_length(public_name) between 1 and 60)
);

-- What only the owner may see.
create table public.profile_details (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 60),
  phone_code text check (phone_code ~ '^\+[0-9]{1,4}$'),
  phone text check (phone ~ '^[0-9]{6,14}$'),
  city text check (char_length(city) <= 100),
  avatar_ref text check (char_length(avatar_ref) <= 300)
);

alter table public.profiles enable row level security;
alter table public.profile_details enable row level security;

-- Start from nothing, then grant only what the app needs.
revoke all on public.profiles, public.profile_details from anon, authenticated;
grant select on public.profiles, public.profile_details to authenticated;
grant update (full_name, phone_code, phone, city, avatar_ref)
  on public.profile_details to authenticated;

create policy "Members can read public profiles"
  on public.profiles for select to authenticated
  using (true);

create policy "Owners can read their details"
  on public.profile_details for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Owners can update their details"
  on public.profile_details for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Every new account gets one row in each table, in the same transaction.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, public_name)
  values (new.id, 'Member ' || left(new.id::text, 4));

  insert into public.profile_details (user_id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 60));

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Accounts that existed before this migration.
insert into public.profiles (id, public_name)
select id, 'Member ' || left(id::text, 4) from auth.users;

insert into public.profile_details (user_id, full_name)
select id, left(coalesce(raw_user_meta_data ->> 'full_name', ''), 60) from auth.users;

commit;
