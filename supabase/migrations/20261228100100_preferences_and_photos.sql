-- VEYZO: preferences, and a private place for profile photos.
-- Run after 20261224110000_profiles.sql.

begin;

-- No row means the person never changed anything: the app then uses these same defaults.
create table public.preferences (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  reply_alerts boolean not null default true,
  invite_count boolean not null default true,
  show_name boolean not null default false
);

alter table public.preferences enable row level security;

revoke all on public.preferences from anon, authenticated;
grant select, insert, update on public.preferences to authenticated;

create policy "Owners can read their preferences"
  on public.preferences for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Owners can add their preferences"
  on public.preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Owners can change their preferences"
  on public.preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Photos are saved as <user id>/avatar.jpg. profile_details.avatar_ref says which picture is in use.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 262144, array['image/jpeg'])
on conflict (id) do nothing;

create policy "Owners can read their photo"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

create policy "Owners can add their photo"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

create policy "Owners can replace their photo"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg')
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

create policy "Owners can delete their photo"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

commit;
