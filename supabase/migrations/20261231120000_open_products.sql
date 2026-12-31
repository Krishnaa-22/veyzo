-- VEYZO: the list of product pages, for search engines. Run after 20261231090000_photo_reads.sql.
-- Only products that have such a page, with nothing about who wrote there.

begin;

create function public.open_products()
returns table (id uuid, changed date)
language sql
stable
security definer
set search_path = ''
as $$
  select e.entity_id, max(greatest(e.open_at, c.created_at))::date
  from public.experiences e
  left join public.experience_checkins c on c.experience_id = e.id
  where e.open_at is not null and e.published_at is not null and e.hidden_at is null and e.author_id is not null
  group by e.entity_id
  order by 2 desc, 1
  limit 5000;
$$;

revoke all on function public.open_products() from public, anon, authenticated;
grant execute on function public.open_products() to anon, authenticated;

commit;
