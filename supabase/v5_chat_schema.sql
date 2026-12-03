-- Ogbaki-Ikwerre Version 5 Extension: Direct Chat & Media/File Sharing for Connected Members
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Helper Function: Verify Two Members Have an Accepted Connection
-- ============================================================================
create or replace function public.are_members_connected(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.member_connections mc
    where mc.status = 'accepted'
      and (
        (mc.requester_id = user_a and mc.recipient_id = user_b)
        or (mc.requester_id = user_b and mc.recipient_id = user_a)
      )
  );
$$;

-- ============================================================================
-- 2. Direct Messages Table (Text, Images, Videos, Audio, Documents)
-- ============================================================================
create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  content text,
  attachment_url text,
  attachment_name text,
  attachment_type text, -- image | video | audio | document
  attachment_size integer,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  constraint direct_messages_no_self check (sender_id <> recipient_id),
  constraint direct_messages_has_payload check (
    (content is not null and length(trim(content)) > 0)
    or attachment_url is not null
  )
);

create index if not exists direct_messages_pair_idx
  on public.direct_messages (sender_id, recipient_id, created_at desc);

create index if not exists direct_messages_unread_idx
  on public.direct_messages (recipient_id, is_read)
  where is_read = false;

-- ============================================================================
-- 3. Row Level Security (Only Connected Members Can Chat)
-- ============================================================================
alter table public.direct_messages enable row level security;

drop policy if exists "V5 read own direct messages" on public.direct_messages;
create policy "V5 read own direct messages"
  on public.direct_messages for select
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

drop policy if exists "V5 send message to connected member" on public.direct_messages;
create policy "V5 send message to connected member"
  on public.direct_messages for insert
  with check (
    auth.uid() = sender_id
    and public.are_members_connected(sender_id, recipient_id)
  );

drop policy if exists "V5 recipient mark read" on public.direct_messages;
create policy "V5 recipient mark read"
  on public.direct_messages for update
  using (auth.uid() = recipient_id);

drop policy if exists "V5 sender delete own message" on public.direct_messages;
create policy "V5 sender delete own message"
  on public.direct_messages for delete
  using (auth.uid() = sender_id);

-- ============================================================================
-- 4. Enable Realtime Replication (Idempotent)
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.direct_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ============================================================================
-- 5. Storage Bucket for Shared Chat Files, Photos, Videos & Documents
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('chat-media', 'chat-media', true)
on conflict (id) do nothing;

drop policy if exists "Public read chat media" on storage.objects;
create policy "Public read chat media"
  on storage.objects for select
  using (bucket_id = 'chat-media');

drop policy if exists "Authenticated upload chat media" on storage.objects;
create policy "Authenticated upload chat media"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'chat-media');

drop policy if exists "Authenticated delete own chat media" on storage.objects;
create policy "Authenticated delete own chat media"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'chat-media' and auth.uid()::text = (storage.foldername(name))[1]);
