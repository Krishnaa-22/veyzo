-- VEYZO: inviting people to a community by their email address.
-- Run after 20261228220000_ai_summaries.sql.
--
-- No email is sent. The invitation waits in Veyzo for whoever signs in with that confirmed address.
-- The person who invites is never told whether the address has an account.

begin;

create table public.request_invites (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  state text not null default 'pending' check (state in ('pending', 'accepted', 'declined')),
  created_at timestamptz(3) not null default now(),
  answered_at timestamptz(3),
  unique (community_id, email)
);

create index request_invites_email on public.request_invites (email);

-- Nobody reads or writes this directly: the functions below decide what each person gets.
alter table public.request_invites enable row level security;
revoke all on public.request_invites from anon, authenticated;

-- The address of the person who asks, once they have confirmed it.
create function private.my_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(btrim(u.email)) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
$$;

create function private.owns_community(community uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.communities c join public.requests r on r.id = c.request_id
    where c.id = owns_community.community and r.owner_id = auth.uid() and r.hidden_at is null
  );
$$;

-- ---- for the owner of a community ----

create function public.invite_to(community uuid, email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  address text := lower(btrim(invite_to.email));
begin
  if me is null or not private.owns_community(invite_to.community) or not private.is_open(invite_to.community) then
    raise exception 'Not your community, or it is closed' using errcode = 'insufficient_privilege';
  end if;
  if address = (select lower(btrim(u.email)) from auth.users u where u.id = me) then
    raise exception 'That is your own address' using errcode = 'VZ007';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('invite ' || me::text, 0));
  if (select count(*) from public.request_invites i where i.community_id = invite_to.community) >= 20
    or (select count(*)
        from public.request_invites i
        join public.communities c on c.id = i.community_id
        join public.requests r on r.id = c.request_id
        where r.owner_id = me and i.created_at > now() - interval '1 day') >= 50 then
    raise exception 'Too many invitations' using errcode = 'VZ006';
  end if;

  insert into public.request_invites (community_id, email) values (invite_to.community, address)
  on conflict do nothing;
  return true;
end;
$$;

create function public.community_invites(community uuid)
returns table (id uuid, email text, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.email, i.state
  from public.request_invites i
  where i.community_id = community_invites.community and private.owns_community(community_invites.community)
  order by i.created_at;
$$;

-- Only while it is not answered.
create function public.cancel_invite(invite uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.request_invites i
  where i.id = cancel_invite.invite and i.state = 'pending' and private.owns_community(i.community_id);
  return found;
end;
$$;

-- ---- for the person who is invited ----

-- What waits for an answer, and what was accepted. Requests that closed without an answer are left out.
create function public.my_invitations()
returns table (
  id uuid, state text, share_id uuid, invited_by text, product text, category text,
  budget_mode text, budget_min integer, budget_max integer, priorities text[], note text, closes_at timestamptz, open boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, case when s.member then 'accepted' else i.state end, r.share_id,
         case when f.show_name and btrim(d.full_name) <> ''
              then split_part(btrim(d.full_name), ' ', 1)
              else p.public_name end,
         r.product, r.category, r.budget_mode, r.budget_min, r.budget_max, r.priorities, r.note,
         coalesce(r.closed_at, r.closes_at), private.is_open(c.id)
  from public.request_invites i
  join public.communities c on c.id = i.community_id
  join public.requests r on r.id = c.request_id
  join public.profiles p on p.id = r.owner_id
  left join public.profile_details d on d.user_id = r.owner_id
  left join public.preferences f on f.user_id = r.owner_id
  cross join lateral (
    select exists (
      select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid()
    ) as member
  ) s
  where i.email = private.my_email() and r.hidden_at is null
    and (s.member or (i.state = 'pending' and private.is_open(c.id)))
  order by i.created_at desc
  limit 100;
$$;

create function public.answer_invitation(invite uuid, accept boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  into_community uuid;
begin
  update public.request_invites i
  set state = case when answer_invitation.accept then 'accepted' else 'declined' end, answered_at = now()
  from public.communities c join public.requests r on r.id = c.request_id
  where i.id = answer_invitation.invite and c.id = i.community_id
    and i.email = private.my_email() and i.state = 'pending' and r.hidden_at is null and private.is_open(c.id)
  returning i.community_id into into_community;
  if into_community is null then return false; end if;

  if answer_invitation.accept then
    insert into public.community_members (community_id, user_id) values (into_community, auth.uid())
    on conflict (community_id, user_id) do nothing;
  end if;
  return true;
end;
$$;

-- ---- earlier functions that now know about invitations ----

-- Members can open the link of an invite-only request.
create or replace function public.shared_request(link_id uuid)
returns table (
  product text, category text, variant text, variant_unsure boolean,
  budget_mode text, budget_min integer, budget_max integer,
  priorities text[], note text, visibility text,
  created_at timestamptz, closes_at timestamptz, closed_at timestamptz, is_owner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.product, r.category, r.variant, r.variant_unsure,
         r.budget_mode, r.budget_min, r.budget_max,
         r.priorities, r.note, r.visibility,
         r.created_at, r.closes_at, r.closed_at,
         coalesce(r.owner_id = auth.uid(), false)
  from public.requests r
  where r.share_id = link_id
    and (
      r.owner_id = auth.uid()
      or exists (select 1 from public.communities c where c.request_id = r.id and private.is_member(c.id))
      or (
        r.visibility in ('public', 'link')
        and r.hidden_at is null
        and coalesce(r.closed_at, r.closes_at) > now() - interval '30 days'
      )
    );
$$;

create or replace function public.delete_my_account()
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

  -- Invitations to this address, also those that were never answered.
  delete from public.request_invites i where i.email = private.my_email();

  -- Everything else follows from this row: see "on delete" in the earlier files.
  delete from auth.users u where u.id = me;
  return found;
end;
$$;

revoke all on function
  private.my_email(), private.owns_community(uuid), public.invite_to(uuid, text), public.community_invites(uuid),
  public.cancel_invite(uuid), public.my_invitations(), public.answer_invitation(uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  public.invite_to(uuid, text), public.community_invites(uuid), public.cancel_invite(uuid),
  public.my_invitations(), public.answer_invitation(uuid, boolean)
  to authenticated;

commit;
