-- VEYZO: people can delete their own account.
-- Run after 20261228180000_chat_photos.sql.
--
-- What goes:  the sign-in, profile, preferences, photos, votes and reactions, and the person's own requests
--             with their communities and chats.
-- What stays: messages and reviews in other people's communities, without a name ("Former member"),
--             and the copies kept with reports.

begin;

-- The files of the person who asks. The app removes them first: the database cannot remove files itself.
create function public.my_files()
returns table (bucket text, file text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  where (select auth.uid()) is not null
    and (
      (o.bucket_id = 'avatars' and split_part(o.name, '/', 1) = (select auth.uid())::text)
      or (o.bucket_id = 'chat-photos' and split_part(o.name, '/', 2) = (select auth.uid())::text)
    );
$$;

-- Deletes the account of the person who asks, and nobody else's: it takes no name or number.
create function public.delete_my_account()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then return false; end if;

  -- With the account gone, nobody could remove these any more.
  if exists (select 1 from public.my_files()) then
    raise exception 'Photos have to be removed first' using errcode = 'VZ004';
  end if;

  -- In other people's communities: a message that was only a photo becomes a deleted message,
  -- any other message keeps its words and loses its photo.
  update public.messages m
  set photo_path = null,
      deleted_at = case when m.kind <> 'review' and btrim(m.body) = '' then now() end,
      body = case when m.kind <> 'review' and btrim(m.body) = '' then '' else m.body end
  where m.author_id = me and m.photo_path is not null;

  -- Everything else follows from this row: see "on delete" in the earlier files.
  delete from auth.users u where u.id = me;
  return found;
end;
$$;

revoke all on function public.my_files(), public.delete_my_account() from public, anon, authenticated;
grant execute on function public.my_files(), public.delete_my_account() to authenticated;

commit;
