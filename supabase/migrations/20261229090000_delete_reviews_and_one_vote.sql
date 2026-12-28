-- VEYZO: deleting a review completely, and one voice for each person in the verdict.
-- Run after 20261228235000_compare_products.sql.

begin;

-- Deletes one of your own reviews wherever it stands, also in communities that have closed: its words, votes and XP.
-- What a report copied stays with the report. Answers with the photos that went with it, which the app then removes;
-- nothing when there is no such review of yours.
create function public.delete_review(review uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  photos text[];
begin
  perform 1 from public.experiences e
  where e.id = delete_review.review and e.author_id = auth.uid()
  for update;
  if not found then return null; end if;

  select coalesce(array_agg(m.photo_path) filter (where m.photo_path is not null), '{}') into photos
  from public.messages m where m.experience_id = delete_review.review;

  -- The chats show "This message was deleted" in its place.
  update public.messages m
  set body = '', reply_to = null, link_url = null, price_text = null, seen_text = null,
      experience_id = null, photo_path = null, edited_at = null, deleted_at = now()
  where m.experience_id = delete_review.review;

  delete from public.experiences e where e.id = delete_review.review;
  return photos;
end;
$$;

revoke all on function public.delete_review(uuid) from public, anon, authenticated;
grant execute on function public.delete_review(uuid) to authenticated;

-- As before, but one review for each person: the newest rated one, first of all from this community.
-- So nobody reaches a verdict alone by writing twice.
create or replace function private.evidence_of(community uuid)
returns table (id uuid, here boolean, variant text, usage text, rating integer, features text, body text, tags jsonb, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, v.here, v.variant, v.usage, v.rating, v.features, v.body, private.tags_of(v.id), v.created_at
  from (
  select distinct on (coalesce(e.author_id, e.id)) e.id, s.here, e.variant, e.usage, e.rating, e.features, e.body, e.created_at
  from public.experiences e
  join public.communities c on c.id = evidence_of.community
  join public.requests r on r.id = c.request_id
  cross join lateral (
    select exists (
      select 1 from public.messages m
      where m.community_id = c.id and m.experience_id = e.id and m.hidden_at is null
    ) as here
  ) s
  where e.entity_id = r.entity_id and e.hidden_at is null
    and (s.here or (e.published_at is not null and e.author_id is not null))
    and e.incentive is not true
    and e.usage not in ('One day (first impression)', 'Less than a week')
    and char_length(e.body) >= 40
  order by coalesce(e.author_id, e.id), s.here desc, (e.rating is not null) desc, e.created_at desc
  ) v
  order by v.here desc, v.created_at desc
  limit 60;
$$;

commit;
