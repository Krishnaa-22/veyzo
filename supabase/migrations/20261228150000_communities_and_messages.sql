-- VEYZO: a real community for every request: who is in it, and what they write.
-- Run after 20261228140000_request_limits.sql.
-- Reviews, photos, reactions, invitations and reports come in later files.

begin;

-- One community per request. Deleting the request deletes its community and chat, as the app says.
create table public.communities (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.requests (id) on delete cascade,
  created_at timestamptz(3) not null default now()
);

create table public.community_members (
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  muted boolean not null default false,
  joined_at timestamptz(3) not null default now(),
  primary key (community_id, user_id)
);

create index community_members_user on public.community_members (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  -- Empty after the writer deleted their account: the app shows "Former member".
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  kind text not null check (kind in ('question', 'reply', 'suggestion')),
  body text not null,
  reply_to uuid,
  link_url text check (link_url ~* '^https?://' and char_length(link_url) <= 500),
  price_text text check (char_length(price_text) <= 60),
  seen_text text check (char_length(seen_text) <= 60),
  created_at timestamptz(3) not null default now(),
  edited_at timestamptz(3),
  deleted_at timestamptz(3),
  unique (id, community_id),
  -- A reply can only point to a message in the same community.
  foreign key (reply_to, community_id) references public.messages (id, community_id),
  check (
    (deleted_at is null and char_length(btrim(body)) between 1 and 2000)
    or (deleted_at is not null and body = '')
  )
);

create index messages_in_order on public.messages (community_id, created_at);
create index messages_author on public.messages (author_id);
create index messages_reply on public.messages (reply_to) where reply_to is not null;

alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.messages enable row level security;

revoke all on public.communities, public.community_members, public.messages from anon, authenticated;

-- ---- who may do what: asked in one place, by every rule below ----

create function private.is_member(community uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.community_members m
    where m.community_id = community and m.user_id = (select auth.uid())
  );
$$;

create function private.is_open(community uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.communities c
    join public.requests r on r.id = c.request_id
    where c.id = community and r.closed_at is null and r.closes_at > now()
  );
$$;

revoke all on function private.is_member(uuid), private.is_open(uuid) from public, anon, authenticated;
grant execute on function private.is_member(uuid), private.is_open(uuid) to authenticated;

-- ---- every new request gets its community, with the person who asked as its owner ----

create function private.open_community()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  insert into public.communities (request_id) values (new.id) returning id into new_id;
  insert into public.community_members (community_id, user_id, role) values (new_id, new.owner_id, 'owner');
  return null;
end;
$$;

revoke all on function private.open_community() from public, anon, authenticated;

create trigger open_community
  after insert on public.requests
  for each row execute function private.open_community();

-- Requests that existed before this migration.
insert into public.communities (request_id, created_at)
select id, created_at from public.requests;

insert into public.community_members (community_id, user_id, role, joined_at)
select c.id, r.owner_id, 'owner', r.created_at
from public.communities c join public.requests r on r.id = c.request_id;

-- ---- reading and writing ----

grant select on public.communities, public.community_members, public.messages to authenticated;
grant update (muted) on public.community_members to authenticated;
grant insert (community_id, kind, body, reply_to, link_url, price_text, seen_text) on public.messages to authenticated;

create policy "Members can read their communities"
  on public.communities for select to authenticated
  using (private.is_member(id));

create policy "Members can see who is in their communities"
  on public.community_members for select to authenticated
  using (private.is_member(community_id));

create policy "Members can mute a community for themselves"
  on public.community_members for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Members can read messages"
  on public.messages for select to authenticated
  using (private.is_member(community_id));

-- Closed means read-only, also for someone who does not use the app.
create policy "Members can write while the community is open"
  on public.messages for insert to authenticated
  with check (
    (select auth.uid()) = author_id
    and private.is_member(community_id)
    and private.is_open(community_id)
  );

-- ---- joining, with the secret part of the link. The public list gives it for public requests ----

-- Answers with the community, or nothing when it cannot be joined.
create function public.join_community(link_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  found_id uuid;
begin
  if me is null then return null; end if;

  select c.id into found_id
  from public.communities c
  join public.requests r on r.id = c.request_id
  where r.share_id = link_id
    and (
      exists (select 1 from public.community_members m where m.community_id = c.id and m.user_id = me)
      or (r.visibility in ('public', 'link') and r.closed_at is null and r.closes_at > now())
    );

  if found_id is not null then
    insert into public.community_members (community_id, user_id)
    values (found_id, me)
    on conflict (community_id, user_id) do nothing;
  end if;
  return found_id;
end;
$$;

-- ---- changing and deleting your own messages, while the community is open ----

create function public.edit_message(message_id uuid, new_body text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages m
  set body = new_body, edited_at = now()
  where m.id = message_id and m.author_id = auth.uid() and m.deleted_at is null
    and private.is_member(m.community_id) and private.is_open(m.community_id);
  return found;
end;
$$;

-- The place in the chat stays, everything that was written goes.
create function public.delete_message(message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages m
  set body = '', reply_to = null, link_url = null, price_text = null, seen_text = null,
      edited_at = null, deleted_at = now()
  where m.id = message_id and m.author_id = auth.uid() and m.deleted_at is null
    and private.is_member(m.community_id) and private.is_open(m.community_id);
  return found;
end;
$$;

-- ---- what the screens need to know ----

-- The communities you are in, with the request each one is about. It does not say who asked.
create function public.my_communities()
returns table (
  community_id uuid, role text, muted boolean, share_id uuid,
  product text, category text, variant text, variant_unsure boolean,
  budget_mode text, budget_min integer, budget_max integer,
  priorities text[], note text, visibility text,
  created_at timestamptz, closes_at timestamptz, closed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, m.role, m.muted, r.share_id,
         r.product, r.category, r.variant, r.variant_unsure,
         r.budget_mode, r.budget_min, r.budget_max,
         r.priorities, r.note, r.visibility,
         r.created_at, r.closes_at, r.closed_at
  from public.community_members m
  join public.communities c on c.id = m.community_id
  join public.requests r on r.id = c.request_id
  where m.user_id = (select auth.uid())
  order by r.created_at desc;
$$;

-- Names for the people in a community: "Member ab12", or a first name for those who chose to show it.
create function public.community_people(community uuid)
returns table (user_id uuid, name text, role text, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id,
         case when f.show_name and btrim(d.full_name) <> ''
              then split_part(btrim(d.full_name), ' ', 1)
              else p.public_name end,
         m.role, m.joined_at
  from public.community_members m
  join public.profiles p on p.id = m.user_id
  left join public.profile_details d on d.user_id = m.user_id
  left join public.preferences f on f.user_id = m.user_id
  where m.community_id = community and private.is_member(community)
  order by m.joined_at;
$$;

revoke all on function
  public.join_community(uuid), public.edit_message(uuid, text), public.delete_message(uuid),
  public.my_communities(), public.community_people(uuid)
  from public, anon, authenticated;
grant execute on function
  public.join_community(uuid), public.edit_message(uuid, text), public.delete_message(uuid),
  public.my_communities(), public.community_people(uuid)
  to authenticated;

-- New messages appear at once for everyone in the chat. The reading rule above still decides who gets them.
alter publication supabase_realtime add table public.messages;

commit;
