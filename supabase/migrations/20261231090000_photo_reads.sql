-- VEYZO: how often the AI may read a product name from a photo. Run after 20261231060000_product_page.sql.
-- Only that it was asked is kept, for two days. Never the picture, nor what was in it.

begin;

create table public.photo_reads (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz(3) not null default now()
);
create index photo_reads_recent on public.photo_reads (created_at);
alter table public.photo_reads enable row level security;
revoke all on public.photo_reads from anon, authenticated;

-- True, and counted, while there is room: 10 a day for one person and 90 for all of Veyzo, because the free plan
-- of the AI stops at 100.
create function public.may_read_photo()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  -- One after the other, so that the limits hold.
  perform pg_advisory_xact_lock(hashtextextended('photo reads', 0));
  delete from public.photo_reads r where r.created_at < now() - interval '2 days';
  if (select count(*) from public.photo_reads r where r.created_at > now() - interval '1 day') >= 90
    or (select count(*) from public.photo_reads r where r.created_at > now() - interval '1 day' and r.user_id = me) >= 10 then
    return false;
  end if;
  insert into public.photo_reads (user_id) values (me);
  return true;
end;
$$;

revoke all on function public.may_read_photo() from public, anon, authenticated;
grant execute on function public.may_read_photo() to authenticated;

commit;
