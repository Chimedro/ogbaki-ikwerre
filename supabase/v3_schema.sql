-- Ogbaki-Ikwerre Version 3 Schema: Social Connections, Town Square Posts,
-- Comments, Reactions, Notifications, Diaspora Presence, and Opportunity/Business Upgrades
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Enhance Existing Tables for V3 Social & Economic Layer
-- ============================================================================

-- Profiles: Diaspora & professional presence
alter table if exists public.profiles
  add column if not exists current_location text,
  add column if not exists is_diaspora boolean not null default false,
  add column if not exists profession text;

-- Posts: Allow general Iwhuruohna Town Square posts (lineage_node_id nullable)
-- plus post categories & optional titles
alter table if exists public.posts
  alter column lineage_node_id drop not null;

alter table if exists public.posts
  add column if not exists title text,
  add column if not exists post_type text not null default 'discussion';

-- Opportunities: Remote/Diaspora friendliness & optional application URL/location
alter table if exists public.opportunities
  add column if not exists location text,
  add column if not exists is_remote boolean not null default false,
  add column if not exists application_url text;

-- Businesses: Diaspora business tagging & optional website
alter table if exists public.businesses
  add column if not exists is_diaspora boolean not null default false,
  add column if not exists website text;

-- ============================================================================
-- 2. New Version 3 Social Tables (Document 16 §28)
-- ============================================================================

-- Member Connections (Kinsfolk & Diaspora Networking)
create table if not exists public.member_connections (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending', -- pending | accepted | declined
  relationship_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint member_connections_no_self check (requester_id <> recipient_id),
  unique (requester_id, recipient_id)
);

-- Post Comments
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

-- Post Reactions (respect, celebrate, wisdom)
create table if not exists public.post_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  reaction_type text not null default 'respect',
  created_at timestamptz not null default now(),
  unique (post_id, profile_id)
);

-- Notifications Inbox
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null default 'general',
  title text not null,
  body text,
  link_url text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 3. Row Level Security (RLS) for V3 Tables
-- ============================================================================
alter table public.posts enable row level security;
alter table public.member_connections enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_reactions enable row level security;
alter table public.notifications enable row level security;
alter table public.opportunities enable row level security;
alter table public.businesses enable row level security;

-- Posts
drop policy if exists "V3 read posts" on public.posts;
create policy "V3 read posts"
  on public.posts for select using (true);

drop policy if exists "V3 create own post" on public.posts;
create policy "V3 create own post"
  on public.posts for insert
  with check (auth.uid() = author_id);

drop policy if exists "V3 delete own or admin post" on public.posts;
create policy "V3 delete own or admin post"
  on public.posts for delete
  using (auth.uid() = author_id or public.is_ogbaki_admin());

-- Post Comments
drop policy if exists "V3 read post comments" on public.post_comments;
create policy "V3 read post comments"
  on public.post_comments for select using (true);

drop policy if exists "V3 create post comment" on public.post_comments;
create policy "V3 create post comment"
  on public.post_comments for insert
  with check (auth.uid() = author_id);

drop policy if exists "V3 delete own or admin comment" on public.post_comments;
create policy "V3 delete own or admin comment"
  on public.post_comments for delete
  using (auth.uid() = author_id or public.is_ogbaki_admin());

-- Post Reactions
drop policy if exists "V3 read post reactions" on public.post_reactions;
create policy "V3 read post reactions"
  on public.post_reactions for select using (true);

drop policy if exists "V3 react to post" on public.post_reactions;
create policy "V3 react to post"
  on public.post_reactions for insert
  with check (auth.uid() = profile_id);

drop policy if exists "V3 update own reaction" on public.post_reactions;
create policy "V3 update own reaction"
  on public.post_reactions for update
  using (auth.uid() = profile_id);

drop policy if exists "V3 remove own reaction" on public.post_reactions;
create policy "V3 remove own reaction"
  on public.post_reactions for delete
  using (auth.uid() = profile_id);

-- Member Connections
drop policy if exists "V3 read own connections" on public.member_connections;
create policy "V3 read own connections"
  on public.member_connections for select
  using (auth.uid() = requester_id or auth.uid() = recipient_id);

drop policy if exists "V3 request connection" on public.member_connections;
create policy "V3 request connection"
  on public.member_connections for insert
  with check (auth.uid() = requester_id);

drop policy if exists "V3 update connection" on public.member_connections;
create policy "V3 update connection"
  on public.member_connections for update
  using (auth.uid() = requester_id or auth.uid() = recipient_id);

drop policy if exists "V3 delete connection" on public.member_connections;
create policy "V3 delete connection"
  on public.member_connections for delete
  using (auth.uid() = requester_id or auth.uid() = recipient_id);

-- Notifications
drop policy if exists "V3 read own notifications" on public.notifications;
create policy "V3 read own notifications"
  on public.notifications for select
  using (auth.uid() = recipient_id);

drop policy if exists "V3 create notification" on public.notifications;
create policy "V3 create notification"
  on public.notifications for insert
  with check (auth.uid() is not null and (actor_id is null or actor_id = auth.uid()));

drop policy if exists "V3 update own notifications" on public.notifications;
create policy "V3 update own notifications"
  on public.notifications for update
  using (auth.uid() = recipient_id);

drop policy if exists "V3 delete own notifications" on public.notifications;
create policy "V3 delete own notifications"
  on public.notifications for delete
  using (auth.uid() = recipient_id);

-- Opportunities & Businesses
drop policy if exists "V3 read opportunities" on public.opportunities;
create policy "V3 read opportunities"
  on public.opportunities for select using (true);

drop policy if exists "V3 insert opportunities" on public.opportunities;
create policy "V3 insert opportunities"
  on public.opportunities for insert
  with check (auth.uid() = provider_id);

drop policy if exists "V3 update own opportunities" on public.opportunities;
create policy "V3 update own opportunities"
  on public.opportunities for update
  using (auth.uid() = provider_id or public.is_ogbaki_admin());

drop policy if exists "V3 read businesses" on public.businesses;
create policy "V3 read businesses"
  on public.businesses for select using (true);

drop policy if exists "V3 insert businesses" on public.businesses;
create policy "V3 insert businesses"
  on public.businesses for insert
  with check (auth.uid() = owner_id);

drop policy if exists "V3 update own businesses" on public.businesses;
create policy "V3 update own businesses"
  on public.businesses for update
  using (auth.uid() = owner_id or public.is_ogbaki_admin());
