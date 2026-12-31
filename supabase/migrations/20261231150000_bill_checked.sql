-- VEYZO: "Bill checked". Run after 20261231120000_open_products.sql.
-- Whoever wrote a review can add a photo of the bill. Only a moderator sees it, and says "checked" or "can't tell".
-- The photo has to be gone before that is saved, because a bill can show a name, an address and a phone number.
-- It changes nothing in a verdict: a badge beside the review is all.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bills', 'bills', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- file is there only while the bill waits.
create table public.review_bills (
  experience_id uuid primary key references public.experiences (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  state text not null default 'waiting' check (state in ('waiting', 'checked', 'unclear')),
  file text unique,
  sent_at timestamptz(3) not null default now(),
  decided_at timestamptz(3),
  decided_by uuid references auth.users (id) on delete set null,
  check ((state = 'waiting') = (file is not null)),
  check (file ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and starts_with(file, user_id::text || '/'))
);
create index review_bills_user on public.review_bills (user_id);
create index review_bills_decided_by on public.review_bills (decided_by);

-- Only the functions below reach it.
alter table public.review_bills enable row level security;
revoke all on public.review_bills from public, anon, authenticated;

create function private.bill_checked(experience uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.review_bills b where b.experience_id = bill_checked.experience and b.state = 'checked');
$$;

-- May this moderator decide about a bill of that person? Not about their own, unless nobody else could do it.
create function private.may_judge_bills_of(person uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_moderator() and (
    may_judge_bills_of.person is distinct from (select auth.uid())
    or not exists (select 1 from public.moderators m where m.user_id <> (select auth.uid())));
$$;

-- ---- the files: <person>/<random>.jpg ----

-- Five at a time are more than anyone needs.
create function private.may_send_bill(path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and split_part(path, '/', 1) = (select auth.uid())::text
    and (select count(*) from storage.objects o
         where o.bucket_id = 'bills' and starts_with(o.name, (select auth.uid())::text || '/')) < 5;
$$;

-- What a moderator can open and remove: a bill that waits, and files left behind by a review that is gone.
create function private.may_judge_bill(path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_moderator() and case
    when exists (select 1 from public.review_bills b where b.file = path)
      then exists (select 1 from public.review_bills b where b.file = path and private.may_judge_bills_of(b.user_id))
    else exists (select 1 from storage.objects o
                 where o.bucket_id = 'bills' and o.name = path and o.created_at < now() - interval '1 hour') end;
$$;

create policy "People can add their bills"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'bills' and private.may_send_bill(name));
create policy "People and moderators can see bills"
  on storage.objects for select to authenticated
  using (bucket_id = 'bills'
         and (split_part(name, '/', 1) = (select auth.uid())::text or private.may_judge_bill(name)));
create policy "People and moderators can delete bills"
  on storage.objects for delete to authenticated
  using (bucket_id = 'bills'
         and (split_part(name, '/', 1) = (select auth.uid())::text or private.may_judge_bill(name)));

-- Files that belong to no bill: your own, and for a moderator everyone's after an hour. The app removes them.
create function public.loose_bills()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'bills' and auth.uid() is not null
    and not exists (select 1 from public.review_bills b where b.file = o.name)
    and (split_part(o.name, '/', 1) = auth.uid()::text
         or (private.is_moderator() and o.created_at < now() - interval '1 hour'))
  limit 100;
$$;

-- ---- for the writer ----

-- The photo is stored already. Not for something you got free or were paid for: there is nothing to show then.
create function public.add_bill(review uuid, path text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not starts_with(add_bill.path, me::text || '/') or not exists (
    select 1 from storage.objects o where o.bucket_id = 'bills' and o.name = add_bill.path) then
    return false;
  end if;
  perform 1 from public.experiences e
  where e.id = add_bill.review and e.author_id = me and e.hidden_at is null and e.incentive is not true
  for update;
  if not found then return false; end if;

  insert into public.review_bills as b (experience_id, user_id, file)
  values (add_bill.review, me, add_bill.path)
  on conflict (experience_id) do update
    set state = 'waiting', file = excluded.file, sent_at = now(), decided_at = null, decided_by = null
    where b.state = 'unclear';
  return found;
end;
$$;

-- Before anybody decided. The app then removes the photo, which now belongs to no bill.
create function public.take_back_bill(review uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.review_bills b
  where b.experience_id = take_back_bill.review and b.user_id = auth.uid() and b.state = 'waiting';
  return found;
end;
$$;

-- Which of these reviews have a checked bill. About your own you also hear that it waits, or was not clear.
create function public.bills_of(reviews uuid[])
returns table (review uuid, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.experience_id, b.state
  from public.review_bills b
  join public.experiences e on e.id = b.experience_id
  where auth.uid() is not null and cardinality(bills_of.reviews) <= 300
    and b.experience_id = any (bills_of.reviews)
    and (e.author_id = auth.uid() or (b.state = 'checked' and e.hidden_at is null and (
      (e.published_at is not null and e.author_id is not null) or exists (
        select 1 from public.messages m
        where m.experience_id = e.id and m.hidden_at is null and private.is_member(m.community_id)))));
$$;

-- ---- for moderators ----

create function public.bills_page()
returns table (
  review uuid, file text, product text, category text, usage text, rating integer, body text,
  written_at timestamptz, sent_at timestamptz, written_by text, mine boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.experience_id, b.file, e.product, n.category, e.usage, e.rating, e.body, e.created_at, b.sent_at,
         coalesce(a.public_name, 'Former member'), b.user_id = auth.uid()
  from public.review_bills b
  join public.experiences e on e.id = b.experience_id
  left join public.entities n on n.id = e.entity_id
  left join public.profiles a on a.id = b.user_id
  where b.state = 'waiting' and private.may_judge_bills_of(b.user_id)
  order by b.sent_at
  limit 50;
$$;

-- How many bills wait for you; empty for everyone who is not a moderator.
create function public.bills_waiting()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.is_moderator() then (
    select count(*)::integer from public.review_bills b
    where b.state = 'waiting' and private.may_judge_bills_of(b.user_id)) end;
$$;

-- path: the photo that was looked at, in case the writer has sent another one since.
create function public.judge_bill(review uuid, path text, clear boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_moderator() then
    raise exception 'Only for moderators' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'bills' and o.name = judge_bill.path) then
    raise exception 'The photo has to be removed first' using errcode = 'VZ004';
  end if;
  update public.review_bills b
  set state = case when judge_bill.clear then 'checked' else 'unclear' end, file = null,
      decided_at = now(), decided_by = auth.uid()
  where b.experience_id = judge_bill.review and b.file = judge_bill.path and b.state = 'waiting'
    and private.may_judge_bills_of(b.user_id);
  return found;
end;
$$;

-- ---- what was there already ----

-- Deleting an account takes the bills along: it refuses while one of these files is left.
create or replace function public.my_files()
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
      (o.bucket_id in ('avatars', 'bills') and split_part(o.name, '/', 1) = (select auth.uid())::text)
      or (o.bucket_id = 'chat-photos' and split_part(o.name, '/', 2) = (select auth.uid())::text)
    );
$$;

-- As before, and each review says whether its bill was checked.
create or replace function public.product_page(item uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with shown as (
    select e.*, private.rating_now(e.id, e.rating) as stars, private.checkins_of(e.id) as later
    from public.experiences e
    where e.entity_id = coalesce(
        (select n.id from public.entities n where n.id = product_page.item),
        (select r.entity_id from public.experiences r
         where r.id = product_page.item and r.open_at is not null and r.published_at is not null
           and r.hidden_at is null and r.author_id is not null))
      and e.open_at is not null and e.published_at is not null and e.hidden_at is null and e.author_id is not null
  ), counted as (
    select distinct on (s.author_id) s.id, s.stars, s.not_for, s.created_at
    from shown s
    where s.incentive is not true and char_length(s.body) >= 40
      and (s.usage not in ('One day (first impression)', 'Less than a week') or s.later <> '[]')
    order by s.author_id, (s.stars is not null) desc, s.created_at desc
  ), asked as (
    select distinct on (s.author_id) c.again
    from shown s join public.experience_checkins c on c.experience_id = s.id
    where c.after_months >= 6 and s.incentive is not true
    order by s.author_id, c.created_at desc
  ), warned as (
    select distinct on (lower(c.not_for)) c.not_for, c.created_at
    from counted c where c.not_for <> '' order by lower(c.not_for), c.created_at desc
  )
  select jsonb_build_object(
    'id', n.id,
    'product', (select s.product from shown s order by s.open_at desc limit 1),
    'category', n.category,
    'verdict', v.verdict, 'rating', v.rating, 'owners', v.owners,
    'again', (select count(*) from asked a where a.again),
    'asked', (select count(*) from asked),
    'avoid', (
      select coalesce(jsonb_agg(w.not_for order by w.created_at desc), '[]')
      from (select * from warned order by created_at desc limit 5) w),
    'broke', private.faults_in(array(select c.id from counted c)),
    'total', (select count(*) from shown),
    'reviews', (
      select jsonb_agg(jsonb_build_object(
        'variant', s.variant, 'usage', s.usage, 'rating', s.rating, 'features', s.features, 'body', s.body,
        'not_for', s.not_for, 'incentive', s.incentive is true, 'bill', private.bill_checked(s.id), 'month', to_char(s.created_at, 'YYYY-MM'), 'later', s.later,
        'faults', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'after', coalesce(c.after_months, 0), 'wrong', f.wrong, 'part', f.part, 'started', f.started, 'fixed', f.fixed)
            order by f.about), '[]')
          from public.experience_faults f
          left join public.experience_checkins c on c.experience_id = f.experience_id and c.due = f.about
          where f.experience_id = s.id)
      ) order by s.created_at desc)
      from (select * from shown order by created_at desc limit 50) s))
  from public.entities n
  cross join lateral (
    select case when count(c.stars) < 2 then 'INSUFFICIENT EVIDENCE'
                when avg(c.stars) >= 4 then 'RECOMMEND'
                when avg(c.stars) <= 2 then 'NOT RECOMMENDED'
                else 'CONSIDER' end as verdict,
           case when count(c.stars) >= 2 then round(avg(c.stars), 1) end as rating,
           count(*) as owners
    from counted c
  ) v
  where n.id = (select s.entity_id from shown s limit 1);
$$;

revoke all on function
  private.bill_checked(uuid), private.may_judge_bills_of(uuid), private.may_send_bill(text), private.may_judge_bill(text),
  public.loose_bills(), public.add_bill(uuid, text), public.take_back_bill(uuid), public.bills_of(uuid[]),
  public.bills_page(), public.bills_waiting(), public.judge_bill(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function
  private.may_send_bill(text), private.may_judge_bill(text),
  public.loose_bills(), public.add_bill(uuid, text), public.take_back_bill(uuid), public.bills_of(uuid[]),
  public.bills_page(), public.bills_waiting(), public.judge_bill(uuid, text, boolean)
  to authenticated;

commit;
