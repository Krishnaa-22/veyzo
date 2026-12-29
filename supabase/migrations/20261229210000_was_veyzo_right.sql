-- VEYZO: a month after asking, the buyer says whether the advice was right.
-- Run after 20261229180000_checkin_emails.sql. The emails are sent by supabase/functions/reminders.

begin;

-- Ticked while asking.
alter table public.requests add column remind boolean not null default false;
grant insert (remind) on public.requests to authenticated;

-- Whoever asks for a reminder again wants them again.
create function private.want_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.preferences as f (user_id, checkin_emails) values (new.owner_id, true)
  on conflict (user_id) do update set checkin_emails = true;
  return new;
end;
$$;
create trigger want_reminders after insert on public.requests
  for each row when (new.remind) execute function private.want_reminders();

-- What Veyzo said when the request closed. Later reviews change the verdict, but not the advice that was given.
create table public.request_verdicts (
  request_id uuid primary key references public.requests (id) on delete cascade,
  verdict text not null,
  created_at timestamptz(3) not null default now()
);
alter table public.request_verdicts enable row level security;
revoke all on public.request_verdicts from anon, authenticated;

create function private.keep_verdicts()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.request_verdicts (request_id, verdict)
  select r.id, private.verdict_of(c.id) ->> 'verdict'
  from public.requests r join public.communities c on c.request_id = r.id
  where least(r.closed_at, r.closes_at) <= now()
    and not exists (select 1 from public.request_verdicts v where v.request_id = r.id)
  order by r.closes_at
  limit 200
  on conflict (request_id) do nothing;
$$;

create table public.outcomes (
  request_id uuid primary key references public.requests (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  -- which question was answered: after 1 month, or after 3 when it was "not yet" the first time
  due smallint not null check (due in (1, 3)),
  bought text not null check (bought in ('yes', 'other', 'no')),
  was_right text check (was_right in ('yes', 'partly', 'no')),
  created_at timestamptz(3) not null default now(),
  check ((was_right is null) = (bought <> 'yes'))
);
create index outcomes_owner on public.outcomes (owner_id);
alter table public.outcomes enable row level security;
revoke all on public.outcomes from anon, authenticated;

-- 1 or 3 when the asker can be asked now, otherwise nothing. Without enough evidence there was no advice to judge.
create function private.outcome_due(request uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select max(d.months)
  from public.requests r
  join public.request_verdicts v on v.request_id = r.id
  cross join (values (1), (3)) as d (months)
  where r.id = outcome_due.request and r.hidden_at is null and v.verdict <> 'INSUFFICIENT EVIDENCE'
    and r.created_at + make_interval(months => d.months) <= now()
    and not exists (
      select 1 from public.outcomes o where o.request_id = r.id and (o.bought <> 'no' or o.due >= d.months)
    );
$$;

create function public.due_outcomes()
returns table (id uuid, product text, verdict text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.product, v.verdict
  from public.requests r join public.request_verdicts v on v.request_id = r.id
  where r.owner_id = auth.uid() and private.outcome_due(r.id) is not null
  order by r.created_at;
$$;

-- False when there is nothing to answer.
create function public.answer_outcome(request uuid, bought text, was_right text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  asked integer;
begin
  perform 1 from public.requests r where r.id = answer_outcome.request and r.owner_id = auth.uid() for update;
  if not found then return false; end if;
  asked := private.outcome_due(answer_outcome.request);
  if asked is null then return false; end if;
  insert into public.outcomes as o (request_id, owner_id, due, bought, was_right)
  values (answer_outcome.request, auth.uid(), asked, answer_outcome.bought, answer_outcome.was_right)
  on conflict on constraint outcomes_pkey
    do update set due = excluded.due, bought = excluded.bought, was_right = excluded.was_right, created_at = now();
  return true;
end;
$$;

-- How often the advice was right, for people who bought it. One answer for each person and product, the newest.
create function public.veyzo_score()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'yes', count(*) filter (where a.was_right = 'yes'),
    'partly', count(*) filter (where a.was_right = 'partly'),
    'no', count(*) filter (where a.was_right = 'no'))
  from (
    select distinct on (o.owner_id, r.entity_id) o.was_right
    from public.outcomes o join public.requests r on r.id = o.request_id
    where o.bought = 'yes' and r.hidden_at is null and auth.uid() is not null
    order by o.owner_id, r.entity_id, o.created_at desc
  ) a;
$$;

-- ---- the emails, the same way as those for check-ins ----

create table public.outcome_emails (
  request_id uuid not null references public.requests (id) on delete cascade,
  due smallint not null check (due in (1, 3)),
  waiting boolean not null default false,
  tries smallint not null default 1,
  created_at timestamptz(3) not null default now(),
  primary key (request_id, due)
);
alter table public.outcome_emails enable row level security;
revoke all on public.outcome_emails from anon, authenticated;

create function public.claim_outcome_emails(at_most integer default 20)
returns table (request uuid, due integer, product text, verdict text, email text, stop uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  one record;
begin
  for one in
    select r.id, d.due, r.product, v.verdict, u.email::text as address, r.owner_id
    from public.requests r
    join public.request_verdicts v on v.request_id = r.id
    join auth.users u on u.id = r.owner_id
    left join public.preferences f on f.user_id = r.owner_id
    cross join lateral (select private.outcome_due(r.id) as due) d
    where r.remind and coalesce(f.checkin_emails, true)
      and u.email is not null and u.email_confirmed_at is not null
      and d.due is not null
      and r.created_at + make_interval(months => d.due) > now() - interval '14 days'
      and not exists (select 1 from public.outcome_emails s where s.request_id = r.id and s.due = d.due
                        and (not s.waiting or s.tries >= 3))
    order by r.created_at
    limit least(greatest(at_most, 0), 100)
  loop
    insert into public.outcome_emails as s (request_id, due) values (one.id, one.due)
    on conflict on constraint outcome_emails_pkey do update set waiting = false, tries = s.tries + 1
      where s.waiting and s.tries < 3;
    continue when not found; -- another run was faster
    insert into public.email_stops as t (user_id) values (one.owner_id)
    on conflict on constraint email_stops_pkey do nothing;
    request := one.id;
    due := one.due;
    product := one.product;
    verdict := one.verdict;
    email := one.address;
    select t.token into stop from public.email_stops t where t.user_id = one.owner_id;
    return next;
  end loop;
end;
$$;

create function public.release_outcome_email(request uuid, due integer, counts boolean default true)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.outcome_emails s
  set waiting = true, tries = case when release_outcome_email.counts then s.tries else s.tries - 1 end
  where s.request_id = release_outcome_email.request and s.due = release_outcome_email.due;
$$;

revoke all on function
  private.want_reminders(), private.keep_verdicts(), private.outcome_due(uuid),
  public.due_outcomes(), public.answer_outcome(uuid, text, text), public.veyzo_score(),
  public.claim_outcome_emails(integer), public.release_outcome_email(uuid, integer, boolean)
  from public, anon, authenticated;
grant execute on function public.due_outcomes(), public.answer_outcome(uuid, text, text), public.veyzo_score() to authenticated;
grant execute on function public.claim_outcome_emails(integer), public.release_outcome_email(uuid, integer, boolean) to service_role;

-- Every ten minutes the verdicts of the requests that have just closed are written down.
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('keep-verdicts', '*/10 * * * *', 'select private.keep_verdicts()');
  end if;
end;
$do$;

commit;
