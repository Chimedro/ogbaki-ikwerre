-- Ogbaki-Ikwerre Enhancement #10: Town Square Rich Media, Wins, Music & Youth Promo
-- Paste and run in a BLANK Supabase SQL Editor tab.
-- Safe and idempotent to re-run.

-- ============================================================================
-- 1. Enrich Posts Table with Media, Promo Links & Skill Tags
-- ============================================================================
alter table if exists public.posts
  add column if not exists media_url text,
  add column if not exists media_type text,
  add column if not exists media_name text,
  add column if not exists promo_url text,
  add column if not exists skill_tag text;

-- ============================================================================
-- 2. Storage Bucket for Town Square Photos, Videos, Music & Flyers
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('community-media', 'community-media', true)
on conflict (id) do nothing;

drop policy if exists "Public read community media" on storage.objects;
create policy "Public read community media"
  on storage.objects for select
  using (bucket_id = 'community-media');

drop policy if exists "Authenticated upload community media" on storage.objects;
create policy "Authenticated upload community media"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'community-media');

drop policy if exists "Authenticated delete own community media" on storage.objects;
create policy "Authenticated delete own community media"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'community-media' and auth.uid()::text = (storage.foldername(name))[1]);

-- ============================================================================
-- 3. Enable Realtime Replication on Town Square Activity
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.posts;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.post_comments;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.post_reactions;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
