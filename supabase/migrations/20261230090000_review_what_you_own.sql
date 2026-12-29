-- VEYZO: a review without a request. Run after 20261230060000_not_for.sql.
-- It is an ordinary review that everyone can find: verdicts, check-ins, reports and hiding work as for the others.

begin;

create function public.post_own_review(
  product text, in_category text, used_for text, body text, rating integer,
  not_for text default '', incentive boolean default false, remind boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  entity uuid;
  words text := btrim(coalesce(post_own_review.body, ''));
  new_review uuid;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = 'insufficient_privilege';
  end if;
  -- The same length as a review needs to count in a verdict, and a rating, without which it says little.
  if char_length(btrim(coalesce(post_own_review.product, ''))) not between 1 and 120
    or char_length(words) not between 40 and 2000 or post_own_review.rating is null then
    raise exception 'Something is missing in this review' using errcode = 'check_violation';
  end if;

  -- One at a time for each person, so that the limit holds.
  perform pg_advisory_xact_lock(hashtextextended('own review ' || me::text, 0));
  if (select count(*) from public.experiences e
      where e.author_id = me and e.created_at > now() - interval '1 day'
        and not exists (select 1 from public.messages m where m.experience_id = e.id)) >= 5 then
    -- src/lib/liveChat.js turns these codes into messages for the member.
    raise exception 'Too many reviews in one day' using errcode = 'VZ006';
  end if;

  entity := private.entity_for(btrim(post_own_review.product), post_own_review.in_category);
  if exists (select 1 from public.experiences e
             where e.author_id = me and e.entity_id = entity and lower(btrim(e.body)) = lower(words)) then
    raise exception 'This review was already written' using errcode = 'VZ002';
  end if;

  insert into public.experiences (author_id, product, entity_id, usage, rating, body, incentive, published_at, remind, not_for)
  values (me, btrim(post_own_review.product), entity, post_own_review.used_for, post_own_review.rating, words,
          coalesce(post_own_review.incentive, false), now(), coalesce(post_own_review.remind, false),
          btrim(regexp_replace(coalesce(post_own_review.not_for, ''), '\s+', ' ', 'g')))
  returning id into new_review;

  -- Whoever asks for reminders again wants them again.
  if post_own_review.remind then
    insert into public.preferences as f (user_id, checkin_emails) values (me, true)
    on conflict (user_id) do update set checkin_emails = true;
  end if;
  return new_review;
end;
$$;

revoke all on function public.post_own_review(text, text, text, text, integer, text, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.post_own_review(text, text, text, text, integer, text, boolean, boolean) to authenticated;

commit;
