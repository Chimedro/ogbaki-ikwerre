-- Ogbaki-Ikwerre Enhancement #14: WhatsApp-Style 24-Hour Member Statuses (Text, Image, Video, Link)
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Member Statuses Table (Auto-expiring after 24 hours)
-- ============================================================================
create table if not exists public.member_statuses (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  status_type text not null check (status_type in ('text', 'image', 'video', 'link')),
  text_content text,
  background_color text not null default '#065f46',
  media_url text,
  media_name text,
  media_size integer,
  link_url text,
  link_title text,
  visibility text not null default 'connections' check (visibility in ('connections', 'community')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint member_statuses_valid_payload check (
    (status_type = 'text' and text_content is not null and length(trim(text_content)) > 0)
    or (status_type in ('image', 'video') and media_url is not null and length(trim(media_url)) > 0)
    or (status_type = 'link' and link_url is not null and length(trim(link_url)) > 0)
  )
);

create index if not exists member_statuses_active_idx
  on public.member_statuses (expires_at desc, created_at desc);

create index if not exists member_statuses_author_idx
  on public.member_statuses (author_id, created_at desc);

-- ============================================================================
-- 2. Status View Receipts ("Seen by")
-- ============================================================================
create table if not exists public.member_status_views (
  status_id uuid not null references public.member_statuses(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (status_id, viewer_id)
);

create index if not exists member_status_views_viewer_idx
  on public.member_status_views (viewer_id, viewed_at desc);

-- ============================================================================
-- 3. Row Level Security (24-Hour Expiry + Friends / Community Privacy)
-- ============================================================================
alter table public.member_statuses enable row level security;
alter table public.member_status_views enable row level security;

drop policy if exists "V14 read active statuses" on public.member_statuses;
create policy "V14 read active statuses"
  on public.member_statuses for select
  using (
    expires_at > now()
    and (
      auth.uid() = author_id
      or (visibility = 'community' and auth.uid() is not null)
      or (
        visibility = 'connections'
        and public.are_members_connected(auth.uid(), author_id)
      )
    )
  );

drop policy if exists "V14 insert own status" on public.member_statuses;
create policy "V14 insert own status"
  on public.member_statuses for insert
  to authenticated
  with check (auth.uid() = author_id);

drop policy if exists "V14 delete own status" on public.member_statuses;
create policy "V14 delete own status"
  on public.member_statuses for delete
  to authenticated
  using (auth.uid() = author_id or public.is_ogbaki_admin());

drop policy if exists "V14 read status views" on public.member_status_views;
create policy "V14 read status views"
  on public.member_status_views for select
  to authenticated
  using (
    auth.uid() = viewer_id
    or exists (
      select 1
      from public.member_statuses ms
      where ms.id = status_id
        and ms.author_id = auth.uid()
    )
  );

drop policy if exists "V14 insert status view" on public.member_status_views;
create policy "V14 insert status view"
  on public.member_status_views for insert
  to authenticated
  with check (
    auth.uid() = viewer_id
    and exists (
      select 1
      from public.member_statuses ms
      where ms.id = status_id
        and ms.expires_at > now()
        and (
          ms.visibility = 'community'
          or public.are_members_connected(auth.uid(), ms.author_id)
        )
    )
  );

drop policy if exists "V14 update own status view" on public.member_status_views;
create policy "V14 update own status view"
  on public.member_status_views for update
  to authenticated
  using (auth.uid() = viewer_id)
  with check (auth.uid() = viewer_id);

-- ============================================================================
-- 4. Enable Realtime Replication
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.member_statuses;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ============================================================================
-- 5. Storage Bucket for 24-Hour Status Photos & Videos
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('status-media', 'status-media', true)
on conflict (id) do nothing;

drop policy if exists "Public read status media" on storage.objects;
create policy "Public read status media"
  on storage.objects for select
  using (bucket_id = 'status-media');

drop policy if exists "Authenticated upload status media" on storage.objects;
create policy "Authenticated upload status media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'status-media'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Authenticated delete own status media" on storage.objects;
create policy "Authenticated delete own status media"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'status-media'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
