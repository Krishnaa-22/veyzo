-- VEYZO: comparing two products by the reviews that everyone can find.
-- Run after 20261228230000_invitations.sql.

begin;

-- The public reviews that count, one for each writer and product: the newest.
-- The rule is the one of private.evidence_of: a week of use, 40 characters, not free or paid.
create function private.public_evidence()
returns table (entity_id uuid, id uuid, product text, usage text, rating integer, body text, xp integer, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (e.entity_id, e.author_id)
         e.entity_id, e.id, e.product, e.usage, e.rating, e.body, private.xp_of(e.id), e.created_at
  from public.experiences e
  where e.published_at is not null and e.hidden_at is null and e.author_id is not null
    and e.incentive is not true and e.rating is not null
    and e.usage not in ('One day (first impression)', 'Less than a week')
    and char_length(e.body) >= 40
  order by e.entity_id, e.author_id, e.created_at desc;
$$;

-- What can be compared. The name is taken from a public review, never from a request.
create function public.comparable_products()
returns table (id uuid, name text, category text, reviews bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select v.entity_id, btrim((array_agg(v.product order by v.created_at desc))[1]), n.category, count(*)
  from private.public_evidence() v
  join public.entities n on n.id = v.entity_id
  where auth.uid() is not null
  group by v.entity_id, n.category
  order by count(*) desc, 2
  limit 500;
$$;

-- One row for each of the two products that has public reviews.
-- An average needs two ratings: below that it stays empty, and the count says why.
create function public.compare_products(first uuid, second uuid, used_for text default null)
returns table (
  id uuid, name text, category text,
  rating numeric, reviews bigint, use_rating numeric, use_reviews bigint, long_rating numeric, long_reviews bigint,
  best text, best_rating integer, worst text, worst_rating integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with v as (
    select e.*,
           e.usage in ('6 to 12 months', 'More than a year') as long,
           exists (
             select 1
             from public.experience_tags x join public.classification_options o on o.id = x.option_id
             where x.experience_id = e.id and o.layer = 'purpose' and lower(o.name) = lower(compare_products.used_for)
           ) as fits
    from private.public_evidence() e
    where auth.uid() is not null and e.entity_id in (compare_products.first, compare_products.second)
  )
  select v.entity_id, btrim((array_agg(v.product order by v.created_at desc))[1]), n.category,
         case when count(*) >= 2 then round(avg(v.rating), 1) end, count(*),
         case when count(*) filter (where v.fits) >= 2 then round(avg(v.rating) filter (where v.fits), 1) end,
         count(*) filter (where v.fits),
         case when count(*) filter (where v.long) >= 2 then round(avg(v.rating) filter (where v.long), 1) end,
         count(*) filter (where v.long),
         left((array_agg(v.body order by v.rating desc, v.xp desc, v.created_at desc))[1], 240), max(v.rating),
         -- With one review there is no other owner to set against it.
         case when count(*) >= 2 then left((array_agg(v.body order by v.rating, v.xp, v.created_at))[1], 240) end,
         case when count(*) >= 2 then min(v.rating) end
  from v
  join public.entities n on n.id = v.entity_id
  group by v.entity_id, n.category;
$$;

revoke all on function
  private.public_evidence(), public.comparable_products(), public.compare_products(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.comparable_products(), public.compare_products(uuid, uuid, text) to authenticated;

commit;
