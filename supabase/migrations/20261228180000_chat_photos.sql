-- VEYZO: photos in real communities.
-- Run after 20261228170000_moderation_and_reactions.sql.

begin;

-- Photos are saved as <community>/<person>/<random>.jpg. The app makes them small before sending.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-photos', 'chat-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

alter table public.messages add column photo_path text;

-- A photo belongs to one message, in the community it was sent to.
alter table public.messages add constraint messages_photo_check check (
  photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
  and starts_with(photo_path, community_id::text || '/')
);
create unique index messages_photo on public.messages (photo_path) where photo_path is not null;

-- As before, but with a photo the words may be left out.
alter table public.messages drop constraint messages_check;
alter table public.messages add constraint messages_check check (
  case
    when deleted_at is not null then body = '' and experience_id is null and photo_path is null
    when kind = 'review' then body = '' and experience_id is not null
    else experience_id is null and char_length(body) <= 2000
      and (photo_path is not null or char_length(btrim(body)) >= 1)
  end
);

grant insert (photo_path) on public.messages to authenticated;

alter policy "Members can write while the community is open" on public.messages
  with check (
    (select auth.uid()) = author_id
    and private.is_member(community_id)
    and private.is_open(community_id)
    and (
      photo_path is null
      or starts_with(photo_path, community_id::text || '/' || (select auth.uid())::text || '/')
    )
  );

-- ---- the files ----

-- May this person put a file here? Only in their own folder of an open community they are in.
create function private.may_send_photo(path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and split_part(path, '/', 2) = (select auth.uid())::text
    and exists (
      select 1 from public.communities c
      where c.id::text = split_part(path, '/', 1) and private.is_member(c.id) and private.is_open(c.id)
    );
$$;

-- A photo is seen by those who can read its message: not when that was deleted or hidden.
create function private.may_see_photo(path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messages m
    left join public.experiences e on e.id = m.experience_id
    where m.photo_path = path and m.hidden_at is null and e.hidden_at is null
      and private.is_member(m.community_id)
  );
$$;

revoke all on function private.may_send_photo(text), private.may_see_photo(text) from public, anon, authenticated;
grant execute on function private.may_send_photo(text), private.may_see_photo(text) to authenticated;

create policy "Members can add chat photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-photos' and private.may_send_photo(name));

create policy "Members can see chat photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-photos'
    and (split_part(name, '/', 2) = (select auth.uid())::text or private.may_see_photo(name))
  );

create policy "Members can delete their chat photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'chat-photos' and split_part(name, '/', 2) = (select auth.uid())::text);

-- Files whose message is gone, for example because the request was deleted. Nobody but the sender can open them.
-- To clear them, delete these files in the Supabase dashboard under Storage.
create view private.leftover_photos as
select o.name as file, o.created_at
from storage.objects o
where o.bucket_id = 'chat-photos'
  and o.created_at < now() - interval '1 day'
  and not exists (select 1 from public.messages m where m.photo_path = o.name);

revoke all on private.leftover_photos from public, anon, authenticated;

-- ---- the functions that now know about photos ----

create or replace function public.delete_message(message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages m
  set body = '', reply_to = null, link_url = null, price_text = null, seen_text = null,
      experience_id = null, photo_path = null, edited_at = null, deleted_at = now()
  where m.id = message_id and m.author_id = auth.uid() and m.deleted_at is null
    and private.is_member(m.community_id) and private.is_open(m.community_id);
  return found;
end;
$$;

create or replace function public.send_report(community uuid, message uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target record;
begin
  if me is null or not private.is_member(send_report.community) then return false; end if;

  if send_report.message is null then
    select r.owner_id as about, null::uuid as experience,
           concat_ws(E'\n', r.product, r.variant, array_to_string(r.priorities, ', '), r.note) as content
    into target
    from public.communities c join public.requests r on r.id = c.request_id
    where c.id = send_report.community and r.owner_id <> me;
  else
    select m.author_id as about, m.experience_id as experience,
           concat_ws(E'\n', coalesce(e.body, m.body), nullif(e.features, ''), m.link_url, m.price_text,
                     'Photo: ' || m.photo_path) as content
    into target
    from public.messages m left join public.experiences e on e.id = m.experience_id
    where m.id = send_report.message and m.community_id = send_report.community
      and m.author_id is distinct from me and m.deleted_at is null and m.hidden_at is null;
  end if;
  if not found then return false; end if;

  perform pg_advisory_xact_lock(hashtextextended('report ' || me::text, 0));
  if (select count(*) from public.reports p
      where p.reporter_id = me and p.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Too many reports in one day' using errcode = 'VZ003';
  end if;

  insert into public.reports (kind, reporter_id, about_id, community_id, message_id, experience_id, content)
  values (case when send_report.message is null then 'community' else 'message' end,
          me, target.about, send_report.community, send_report.message, target.experience, target.content)
  on conflict do nothing;
  return true;
end;
$$;

-- One more thing to pass on, so it is a new function in place of the old one.
drop function public.post_review(uuid, text, text, text, integer, text, text, text, text);

create function public.post_review(
  community uuid, used_for text, body text,
  variant text default '', rating integer default null, features text default '',
  link_url text default null, price_text text default null, seen_text text default null,
  photo_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  about text;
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

  select r.product into about
  from public.communities c join public.requests r on r.id = c.request_id
  where c.id = post_review.community;

  if exists (
    select 1 from public.experiences e
    where e.author_id = me and lower(btrim(e.product)) = lower(btrim(about))
      and lower(btrim(e.body)) = lower(btrim(post_review.body))
  ) then
    -- src/lib/liveChat.js turns this code into a message for the member.
    raise exception 'This review was already written' using errcode = 'VZ002';
  end if;

  insert into public.experiences (author_id, product, variant, usage, rating, features, body)
  values (me, about, coalesce(post_review.variant, ''), post_review.used_for, post_review.rating,
          coalesce(post_review.features, ''), post_review.body)
  returning id into new_review;

  insert into public.messages (community_id, author_id, kind, body, experience_id,
                               link_url, price_text, seen_text, photo_path)
  values (post_review.community, me, 'review', '', new_review,
          post_review.link_url, post_review.price_text, post_review.seen_text, post_review.photo_path)
  returning id into new_message;
  return new_message;
end;
$$;

revoke all on function public.post_review(uuid, text, text, text, integer, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.post_review(uuid, text, text, text, integer, text, text, text, text, text)
  to authenticated;

commit;
